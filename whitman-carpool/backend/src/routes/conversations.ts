import { Router, Response } from 'express';
import { z } from 'zod';
import { Conversation, ConversationSubject, HousingStatus, LostFoundStatus, MarketItemStatus, PrismaClient } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { consume, tooMany, LIMITS } from '../services/rateLimit.js';
import { sendMessageEmail } from '../services/email.js';
import { rideLabel } from '../services/notifications.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

const MAX_MESSAGES = 200;

const startSchema = z.object({
  subjectType: z.nativeEnum(ConversationSubject),
  subjectId: z.string().uuid(),
});

const messageSchema = z.object({
  body: z.string().trim().min(1, 'Write a message').max(2000),
});

const personSelect = { id: true, name: true, avatarUrl: true, isVerified: true } as const;

const SUBJECT_PATHS: Record<ConversationSubject, string> = {
  RIDE: '/rides',
  HOUSING: '/housing',
  MARKET: '/marketplace',
  LOST_FOUND: '/lost-found',
};

export function subjectLink(c: Pick<Conversation, 'subjectType' | 'subjectId'>): string {
  return `${SUBJECT_PATHS[c.subjectType]}/${c.subjectId}`;
}

// The post's owner and a title to show in the inbox, or null if it can't be messaged about
async function findSubject(
  prisma: PrismaClient,
  type: ConversationSubject,
  id: string
): Promise<{ ownerId: string; title: string } | null> {
  if (type === ConversationSubject.RIDE) {
    const ride = await prisma.ride.findUnique({ where: { id } });
    return ride ? { ownerId: ride.driverId, title: rideLabel(ride) } : null;
  }
  if (type === ConversationSubject.HOUSING) {
    const listing = await prisma.housingListing.findUnique({ where: { id } });
    return listing && listing.status !== HousingStatus.REMOVED ? { ownerId: listing.ownerId, title: listing.title } : null;
  }
  if (type === ConversationSubject.LOST_FOUND) {
    const post = await prisma.lostFoundPost.findUnique({ where: { id } });
    return post && post.status !== LostFoundStatus.REMOVED ? { ownerId: post.posterId, title: post.title } : null;
  }
  const item = await prisma.marketItem.findUnique({ where: { id } });
  return item && item.status !== MarketItemStatus.REMOVED ? { ownerId: item.sellerId, title: item.title } : null;
}

function isUnreadFor(c: Conversation, userId: string): boolean {
  if (!c.lastMessageAt || c.lastSenderId === userId) return false;
  const readAt = c.ownerId === userId ? c.ownerReadAt : c.memberReadAt;
  return !readAt || readAt < c.lastMessageAt;
}

async function loadOwn(prisma: PrismaClient, id: string, userId: string) {
  const conversation = await prisma.conversation.findUnique({ where: { id } });
  if (!conversation || (conversation.ownerId !== userId && conversation.memberId !== userId)) return null;
  return conversation;
}

// GET /conversations - The current user's inbox, newest activity first
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;

    const conversations = await prisma.conversation.findMany({
      // Owners only see a thread once the other person has written something
      where: { OR: [{ ownerId: userId, lastMessageAt: { not: null } }, { memberId: userId }] },
      orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      take: 100,
      include: {
        owner: { select: personSelect },
        member: { select: personSelect },
        messages: { orderBy: { createdAt: 'desc' }, take: 1, select: { body: true, senderId: true, createdAt: true } },
      },
    });

    res.json({
      conversations: conversations.map(({ owner, member, messages, ...c }) => ({
        id: c.id,
        subjectType: c.subjectType,
        subjectId: c.subjectId,
        subjectTitle: c.subjectTitle,
        link: subjectLink(c),
        isOwner: c.ownerId === userId,
        other: c.ownerId === userId ? member : owner,
        lastMessage: messages[0] ?? null,
        lastMessageAt: c.lastMessageAt,
        unread: isUnreadFor(c as Conversation, userId),
      })),
    });
  } catch (error) {
    console.error('List conversations error:', error);
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

// GET /conversations/unread-count - Cheap poll for the header inbox: threads with unread messages
router.get('/unread-count', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS "count" FROM "Conversation"
      WHERE "lastMessageAt" IS NOT NULL AND "lastSenderId" <> ${userId} AND (
        ("ownerId" = ${userId} AND ("ownerReadAt" IS NULL OR "ownerReadAt" < "lastMessageAt")) OR
        ("memberId" = ${userId} AND ("memberReadAt" IS NULL OR "memberReadAt" < "lastMessageAt"))
      )`;
    res.json({ unreadCount: Number(rows[0]?.count ?? 0) });
  } catch (error) {
    console.error('Unread messages count error:', error);
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

// POST /conversations - Open (or reopen) a thread with the person behind a ride, listing, item or lost & found post
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;

    const validation = startSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'Validation failed', details: validation.error.errors });
    }
    const { subjectType, subjectId } = validation.data;

    const subject = await findSubject(prisma, subjectType, subjectId);
    if (!subject) return res.status(404).json({ error: 'That post is no longer available' });
    if (subject.ownerId === userId) return res.status(400).json({ error: 'You can’t message yourself' });

    const conversation = await prisma.conversation.upsert({
      where: { subjectType_subjectId_memberId: { subjectType, subjectId, memberId: userId } },
      create: { subjectType, subjectId, subjectTitle: subject.title, ownerId: subject.ownerId, memberId: userId },
      update: {},
    });

    res.json({ conversation: { id: conversation.id } });
  } catch (error) {
    console.error('Start conversation error:', error);
    res.status(500).json({ error: 'Failed to start a conversation' });
  }
});

// GET /conversations/:id - A thread's messages; marks it read for the current user
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;

    const conversation = await loadOwn(prisma, req.params.id, userId);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    const isOwner = conversation.ownerId === userId;
    const [other, recent] = await Promise.all([
      prisma.user.findUnique({ where: { id: isOwner ? conversation.memberId : conversation.ownerId }, select: personSelect }),
      prisma.message.findMany({
        where: { conversationId: conversation.id },
        orderBy: { createdAt: 'desc' },
        take: MAX_MESSAGES,
        select: { id: true, senderId: true, body: true, createdAt: true },
      }),
    ]);

    if (isUnreadFor(conversation, userId)) {
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: isOwner ? { ownerReadAt: new Date() } : { memberReadAt: new Date() },
      });
    }

    res.json({
      conversation: {
        id: conversation.id,
        subjectType: conversation.subjectType,
        subjectId: conversation.subjectId,
        subjectTitle: conversation.subjectTitle,
        link: subjectLink(conversation),
        isOwner,
        other,
      },
      messages: recent.reverse(),
    });
  } catch (error) {
    console.error('Get conversation error:', error);
    res.status(500).json({ error: 'Failed to load messages' });
  }
});

// POST /conversations/:id/messages - Send a message
router.post('/:id/messages', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;

    const hit = await consume(prisma, `message:${userId}`, LIMITS.message);
    if (!hit.allowed) return tooMany(res, hit.retryAfterSec, 'You’re sending messages too quickly. Try again in a bit.');

    const validation = messageSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: validation.error.errors[0]?.message ?? 'Validation failed' });
    }

    const conversation = await loadOwn(prisma, req.params.id, userId);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });

    const isOwner = conversation.ownerId === userId;
    const recipientId = isOwner ? conversation.memberId : conversation.ownerId;
    // Email only on the first message the recipient hasn't seen, not on every one in a burst
    const recipientCaughtUp = !isUnreadFor(conversation, recipientId);

    const now = new Date();
    const [message] = await prisma.$transaction([
      prisma.message.create({
        data: { conversationId: conversation.id, senderId: userId, body: validation.data.body, createdAt: now },
        select: { id: true, senderId: true, body: true, createdAt: true },
      }),
      prisma.conversation.update({
        where: { id: conversation.id },
        data: { lastMessageAt: now, lastSenderId: userId, ...(isOwner ? { ownerReadAt: now } : { memberReadAt: now }) },
      }),
    ]);

    if (recipientCaughtUp) {
      try {
        const recipient = await prisma.user.findUnique({
          where: { id: recipientId },
          select: { email: true, emailNotifications: true },
        });
        if (recipient?.emailNotifications) {
          await sendMessageEmail(recipient.email, {
            senderName: req.user!.name,
            subjectTitle: conversation.subjectTitle,
            body: message.body,
            conversationId: conversation.id,
          });
        }
      } catch (emailError) {
        // A failed email must not fail the message
        console.error('Message email error:', emailError);
      }
    }

    res.status(201).json({ message });
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

export default router;
