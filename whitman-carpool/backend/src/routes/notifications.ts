import { Router, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { consume } from '../services/rateLimit.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

const RETENTION_DAYS = 60;

// GET /notifications - Latest notifications for the current user
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;

    // Drop old read notifications, at most once an hour across all instances
    try {
      const { allowed } = await consume(prisma, 'cleanup:notifications', { limit: 1, windowSec: 60 * 60 });
      if (allowed) {
        const cutoff = new Date(Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
        await prisma.notification.deleteMany({ where: { readAt: { not: null }, createdAt: { lt: cutoff } } });
      }
    } catch (cleanupError) {
      console.error('Failed to cleanup notifications:', cleanupError);
    }

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);

    res.json({ notifications, unreadCount });
  } catch (error) {
    console.error('List notifications error:', error);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

// GET /notifications/unread-count - Cheap poll for the header bell
router.get('/unread-count', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const unreadCount = await prisma.notification.count({ where: { userId: req.user!.id, readAt: null } });
    res.json({ unreadCount });
  } catch (error) {
    console.error('Unread count error:', error);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

// POST /notifications/read-all - Mark every notification read
router.post('/read-all', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ message: 'All notifications marked read' });
  } catch (error) {
    console.error('Read all notifications error:', error);
    res.status(500).json({ error: 'Failed to update notifications' });
  }
});

// POST /notifications/:id/read - Mark one notification read
router.post('/:id/read', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    // Scoped to the owner, so another user's id is a no-op
    await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user!.id, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ message: 'Notification marked read' });
  } catch (error) {
    console.error('Read notification error:', error);
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

export default router;
