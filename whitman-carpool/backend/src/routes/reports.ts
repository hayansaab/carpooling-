import { Router, Response } from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { consume, tooMany, LIMITS } from '../services/rateLimit.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schema
const createReportSchema = z.object({
  reportedUserId: z.string().uuid().optional(),
  reportedRideId: z.string().uuid().optional(),
  reportedListingId: z.string().uuid().optional(),
  reportedItemId: z.string().uuid().optional(),
  reportedPostId: z.string().uuid().optional(),
  reportedRequestId: z.string().uuid().optional(),
  reason: z
    .string()
    .trim()
    .min(5, 'Please describe the problem in at least 5 characters.')
    .max(1000, 'Please keep your report under 1000 characters.'),
  description: z.string().trim().max(1000, 'Please keep the details under 1000 characters.').optional(),
}).refine(
  (data) => data.reportedUserId || data.reportedRideId || data.reportedListingId || data.reportedItemId || data.reportedPostId || data.reportedRequestId,
  { message: 'Must report a user, ride, ride request, listing, item, or post' }
);

// POST /reports - Submit a report
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const hit = await consume(prisma, `contact:${req.user!.id}`, LIMITS.contact);
    if (!hit.allowed) return tooMany(res, hit.retryAfterSec, 'You’ve sent a lot of reports. Try again later.');

    const validation = createReportSchema.safeParse(req.body);
    if (!validation.success) {
      // Lead with the first problem in plain words; the app shows `error` as-is.
      return res.status(400).json({
        error: validation.error.errors[0]?.message ?? 'Validation failed',
        details: validation.error.errors,
      });
    }

    const { reportedUserId, reportedRideId, reportedListingId, reportedItemId, reportedPostId, reportedRequestId, reason, description } = validation.data;

    // Verify reported entities exist
    if (reportedUserId) {
      const user = await prisma.user.findUnique({ where: { id: reportedUserId } });
      if (!user) {
        return res.status(404).json({ error: 'Reported user not found' });
      }
      if (reportedUserId === req.user!.id) {
        return res.status(400).json({ error: 'Cannot report yourself' });
      }
    }

    if (reportedRideId) {
      const ride = await prisma.ride.findUnique({ where: { id: reportedRideId } });
      if (!ride) {
        return res.status(404).json({ error: 'Reported ride not found' });
      }
    }

    if (reportedListingId) {
      const listing = await prisma.housingListing.findUnique({ where: { id: reportedListingId } });
      if (!listing) {
        return res.status(404).json({ error: 'Reported listing not found' });
      }
    }

    if (reportedItemId) {
      const item = await prisma.marketItem.findUnique({ where: { id: reportedItemId } });
      if (!item) {
        return res.status(404).json({ error: 'Reported item not found' });
      }
    }

    if (reportedPostId) {
      const post = await prisma.lostFoundPost.findUnique({ where: { id: reportedPostId } });
      if (!post) {
        return res.status(404).json({ error: 'Reported post not found' });
      }
    }

    if (reportedRequestId) {
      const request = await prisma.rideRequest.findUnique({ where: { id: reportedRequestId } });
      if (!request) {
        return res.status(404).json({ error: 'Reported ride request not found' });
      }
    }

    const report = await prisma.report.create({
      data: {
        reporterId: req.user!.id,
        reportedUserId,
        reportedRideId,
        reportedListingId,
        reportedItemId,
        reportedPostId,
        reportedRequestId,
        reason,
        description,
      },
    });

    res.status(201).json({ 
      message: 'Report submitted successfully. Our team will review it.',
      reportId: report.id,
    });
  } catch (error) {
    console.error('Create report error:', error);
    res.status(500).json({ error: 'Failed to submit report' });
  }
});

export default router;
