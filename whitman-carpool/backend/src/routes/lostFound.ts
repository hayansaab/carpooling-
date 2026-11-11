import express, { Router, Response } from 'express';
import { z } from 'zod';
import { put, del } from '@vercel/blob';
import { Prisma, PrismaClient, LostFoundCategory, LostFoundKind, LostFoundStatus } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { IMAGE_TYPES, imageTypeOf } from '../services/images.js';
import { consume, tooMany, LIMITS } from '../services/rateLimit.js';
import { checkUploadedUrl } from '../services/blob.js';
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  PHOTO_PREFIX,
  isLostFoundPhotoUrl,
  isStale,
  isUploadedBy,
  posterSelect,
  staleCutoff,
} from '../services/lostFound.js';
import { afterModeratorRemoval, removalReason } from '../services/moderation.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

const DAY_MS = 24 * 60 * 60 * 1000;

// Validation schemas
const photoUrls = z
  .array(z.string().url().refine(isLostFoundPhotoUrl, 'Upload photos through the app'))
  .max(MAX_PHOTOS, `Up to ${MAX_PHOTOS} photos`);

// A calendar day, "YYYY-MM-DD", no later than tomorrow (time zones) and no
// more than a year back.
const happenedOn = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date')
  .transform((s) => new Date(`${s}T12:00:00.000Z`))
  .refine((d) => !Number.isNaN(d.getTime()), 'Pick a date')
  .refine((d) => d.getTime() <= Date.now() + DAY_MS, 'That date is in the future')
  .refine((d) => d.getTime() >= Date.now() - 365 * DAY_MS, 'That’s over a year ago');

const postFields = z.object({
  kind: z.nativeEnum(LostFoundKind),
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(2000),
  category: z.nativeEnum(LostFoundCategory),
  location: z.string().trim().max(100).nullish(),
  happenedOn,
  photoUrls: photoUrls.default([]),
});

const createPostSchema = postFields;

// CANCELLED and REMOVED only come from DELETE.
const updatePostSchema = postFields.partial().extend({
  status: z.enum([LostFoundStatus.ACTIVE, LostFoundStatus.RESOLVED]).optional(),
  renew: z.literal(true).optional(),
});

const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  kind: z.nativeEnum(LostFoundKind).optional(),
  category: z.nativeEnum(LostFoundCategory).optional(),
});

function validationError(res: Response, error: z.ZodError) {
  return res.status(400).json({ error: 'Validation failed', details: error.errors });
}

async function hasProfilePhoto(prisma: PrismaClient, userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true } });
  return !!user?.avatarUrl;
}

function deletePhotos(urls: string[]) {
  return Promise.all(urls.map((url) => del(url).catch((e) => console.error('Delete lost & found photo error:', e))));
}

// GET /lost-found - Browse open lost and found posts
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = listQuerySchema.safeParse(req.query);
    if (!validation.success) return validationError(res, validation.error);
    const f = validation.data;

    const and: Prisma.LostFoundPostWhereInput[] = [
      { status: LostFoundStatus.ACTIVE },
      { poster: { disabledAt: null } },
      { renewedAt: { gte: staleCutoff() } },
    ];
    if (f.kind) and.push({ kind: f.kind });
    if (f.category) and.push({ category: f.category });
    if (f.q) {
      and.push({
        OR: [
          { title: { contains: f.q, mode: 'insensitive' } },
          { description: { contains: f.q, mode: 'insensitive' } },
          { location: { contains: f.q, mode: 'insensitive' } },
        ],
      });
    }

    const posts = await prisma.lostFoundPost.findMany({
      where: { AND: and },
      include: { poster: { select: posterSelect } },
      orderBy: [{ happenedOn: 'desc' }, { createdAt: 'desc' }],
      take: 120,
    });

    res.json({ posts });
  } catch (error) {
    console.error('List lost & found error:', error);
    res.status(500).json({ error: 'Failed to list posts' });
  }
});

// POST /lost-found - Post something lost or found
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = createPostSchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);
    const data = validation.data;
    if (!data.photoUrls.every((url) => isUploadedBy(url, req.user!.id))) {
      return res.status(400).json({ error: 'Upload photos through the app' });
    }

    if (!(await hasProfilePhoto(prisma, req.user!.id))) {
      return res.status(403).json({ error: 'Add a profile photo before posting' });
    }

    const post = await prisma.lostFoundPost.create({
      data: { ...data, posterId: req.user!.id },
      include: { poster: { select: posterSelect } },
    });

    res.status(201).json({ post });
  } catch (error) {
    console.error('Create lost & found error:', error);
    res.status(500).json({ error: 'Failed to post' });
  }
});

// PUT /lost-found/photos - Upload one photo. The URL then goes into the post's
// photoUrls when it's posted or saved.
router.put(
  '/photos',
  express.raw({ type: Object.keys(IMAGE_TYPES), limit: MAX_PHOTO_BYTES }),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const type = imageTypeOf(req.headers['content-type'], req.body);
      if (!type) {
        return res.status(400).json({ error: 'Upload a JPEG, PNG, or WebP photo.' });
      }

      const hit = await consume(req.app.locals.prisma, `upload:${req.user!.id}`, LIMITS.photoUpload);
      if (!hit.allowed) {
        return tooMany(res, hit.retryAfterSec, 'You’ve uploaded a lot of photos. Try again later.');
      }

      // The random suffix makes each upload a new URL, so the CDN can cache it forever.
      const blob = await put(`${PHOTO_PREFIX.slice(1)}${req.user!.id}.${type.ext}`, req.body, {
        access: 'public',
        addRandomSuffix: true,
        contentType: req.headers['content-type'],
        cacheControlMaxAge: 60 * 60 * 24 * 365,
      });

      checkUploadedUrl(blob.url, PHOTO_PREFIX);
      res.status(201).json({ url: blob.url });
    } catch (error) {
      console.error('Upload lost & found photo error:', error);
      res.status(500).json({ error: 'Failed to upload photo' });
    }
  }
);

// GET /lost-found/mine - The user's own posts
router.get('/mine', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const posts = await prisma.lostFoundPost.findMany({
      where: { posterId: req.user!.id, status: { not: LostFoundStatus.CANCELLED } },
      include: { poster: { select: posterSelect } },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ posts: posts.map((p) => ({ ...p, expired: isStale(p) })) });
  } catch (error) {
    console.error('Get my lost & found error:', error);
    res.status(500).json({ error: 'Failed to get your posts' });
  }
});

// GET /lost-found/:id - Post details
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const post = await prisma.lostFoundPost.findUnique({
      where: { id: req.params.id },
      include: { poster: { select: posterSelect } },
    });

    const isOwner = post?.posterId === req.user!.id;
    if (!post || (post.status === LostFoundStatus.REMOVED && !isOwner && !req.user!.isAdmin)) {
      return res.status(404).json({ error: 'Post not found' });
    }

    res.json({ post: { ...post, expired: isStale(post), isOwner } });
  } catch (error) {
    console.error('Get lost & found error:', error);
    res.status(500).json({ error: 'Failed to get post' });
  }
});

// PATCH /lost-found/:id - Edit a post, mark it resolved, reopen it, or renew it (poster only)
router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = updatePostSchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);
    const { renew, ...data } = validation.data;

    const post = await prisma.lostFoundPost.findUnique({ where: { id: req.params.id } });
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }
    if (post.posterId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the poster can edit this' });
    }
    if (post.status === LostFoundStatus.CANCELLED || post.status === LostFoundStatus.REMOVED) {
      return res.status(400).json({ error: 'This post has been taken down' });
    }

    if (data.photoUrls && !data.photoUrls.every((url) => post.photoUrls.includes(url) || isUploadedBy(url, post.posterId))) {
      return res.status(400).json({ error: 'Upload photos through the app' });
    }

    const update: Prisma.LostFoundPostUpdateInput = { ...data };
    // Reopening a resolved post puts it back at the top of browse.
    const reopening = data.status === LostFoundStatus.ACTIVE && post.status === LostFoundStatus.RESOLVED;
    if (renew || reopening) update.renewedAt = new Date();
    if (data.status === LostFoundStatus.RESOLVED && post.status !== LostFoundStatus.RESOLVED) update.resolvedAt = new Date();
    if (reopening) update.resolvedAt = null;

    const updated = await prisma.lostFoundPost.update({
      where: { id: post.id },
      data: update,
      include: { poster: { select: posterSelect } },
    });

    if (data.photoUrls) {
      await deletePhotos(post.photoUrls.filter((url) => !data.photoUrls!.includes(url)));
    }

    res.json({ post: updated });
  } catch (error) {
    console.error('Update lost & found error:', error);
    res.status(500).json({ error: 'Failed to update post' });
  }
});

// DELETE /lost-found/:id - Take a post down (poster, or an admin)
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const post = await prisma.lostFoundPost.findUnique({ where: { id: req.params.id } });
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const isOwner = post.posterId === req.user!.id;
    if (!isOwner && !req.user!.isAdmin) {
      return res.status(403).json({ error: 'Only the poster can remove this' });
    }
    const moderation = isOwner ? null : removalReason(req.body);
    if (moderation && 'error' in moderation) return res.status(400).json({ error: moderation.error });

    // Photos are kept so admins can still review reports.
    await prisma.lostFoundPost.update({
      where: { id: post.id },
      data: { status: isOwner ? LostFoundStatus.CANCELLED : LostFoundStatus.REMOVED },
    });
    if (moderation) {
      await afterModeratorRemoval(prisma, req.user!.id, {
        ownerId: post.posterId, what: `lost & found post "${post.title}"`, reason: moderation.reason,
        link: `/lost-found/${post.id}`, target: { reportedPostId: post.id },
      });
    }

    res.json({ message: 'Post removed' });
  } catch (error) {
    console.error('Remove lost & found error:', error);
    res.status(500).json({ error: 'Failed to remove post' });
  }
});

export default router;
