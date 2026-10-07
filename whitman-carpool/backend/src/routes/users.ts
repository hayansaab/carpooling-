import express, { Router, Response } from 'express';
import { z } from 'zod';
import { put, del } from '@vercel/blob';
import { PrismaClient, ParticipantStatus, RideStatus, RequestStatus } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schema for profile updates
const updateProfileSchema = z.object({
  name: z.string().min(2).optional(),
  phone: z.string().max(20).optional().nullable(),
  classYear: z.number().int().min(2020).max(2030).optional().nullable(),
  major: z.string().max(100).optional().nullable(),
  pronouns: z.string().max(50).optional().nullable(),
});

// GET /users/me - Get current user profile (full details)
router.get('/me', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        classYear: true,
        major: true,
        pronouns: true,
        isVerified: true,
        avatarUrl: true,
        isAdmin: true,
        createdAt: true,
      },
    });

    res.json({ user });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ error: 'Failed to get profile' });
  }
});

// Photos arrive already cropped and shrunk by the browser (512px, tens of KB),
// so this cap only stops abuse. Vercel caps request bodies at 4.5 MB anyway.
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES: Record<string, { ext: string; matches: (b: Buffer) => boolean }> = {
  'image/webp': { ext: 'webp', matches: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  'image/jpeg': { ext: 'jpg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', matches: (b) => b.toString('hex', 0, 8) === '89504e470d0a1a0a' },
};

// PUT /users/me/avatar - Replace the profile photo. The image goes to Vercel Blob;
// the database only keeps its URL.
router.put(
  '/me/avatar',
  express.raw({ type: Object.keys(AVATAR_TYPES), limit: MAX_AVATAR_BYTES }),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const prisma: PrismaClient = req.app.locals.prisma;
      const type = AVATAR_TYPES[req.headers['content-type'] ?? ''];
      const body = req.body;
      // Check the bytes too, so a mislabeled file can't be stored as an image.
      if (!type || !Buffer.isBuffer(body) || body.length === 0 || !type.matches(body)) {
        return res.status(400).json({ error: 'Upload a JPEG, PNG, or WebP photo.' });
      }

      const userId = req.user!.id;
      const { avatarUrl: previousUrl } = await prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { avatarUrl: true },
      });

      // The random suffix makes each upload a new URL, so the CDN can cache it forever.
      const blob = await put(`avatars/${userId}.${type.ext}`, body, {
        access: 'public',
        addRandomSuffix: true,
        contentType: req.headers['content-type'],
        cacheControlMaxAge: 60 * 60 * 24 * 365,
      });

      const user = await prisma.user.update({
        where: { id: userId },
        data: { avatarUrl: blob.url },
        select: { avatarUrl: true },
      });

      // Don't leave the old photo behind; the new one is already saved.
      if (previousUrl) await del(previousUrl).catch((e) => console.error('Delete old avatar error:', e));

      res.json({ user });
    } catch (error) {
      console.error('Upload avatar error:', error);
      res.status(500).json({ error: 'Failed to upload photo' });
    }
  }
);

// PATCH /users/me - Update current user profile
router.patch('/me', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const validation = updateProfileSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ 
        error: 'Validation failed', 
        details: validation.error.errors 
      });
    }

    const user = await prisma.user.update({
      where: { id: req.user!.id },
      data: validation.data,
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        classYear: true,
        major: true,
        pronouns: true,
        isVerified: true,
        avatarUrl: true,
        isAdmin: true,
      },
    });

    res.json({ user });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// GET /users/me/rides - Get rides where user is driver or passenger
router.get('/me/rides', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;

    // Rides where user is driver
    const ridesAsDriver = await prisma.ride.findMany({
      where: {
        driverId: userId,
        status: { not: RideStatus.CANCELLED },
      },
      include: {
        participants: {
          include: {
            passenger: {
              select: {
                id: true,
                name: true,
                isVerified: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
      orderBy: {
        departureDate: 'desc',
      },
    });

    // Rides where user is passenger
    const participations = await prisma.rideParticipant.findMany({
      where: {
        passengerId: userId,
        status: { not: ParticipantStatus.CANCELLED },
      },
      include: {
        ride: {
          include: {
            driver: {
              select: {
                id: true,
                name: true,
                isVerified: true,
                avatarUrl: true,
                phone: true,
              },
            },
          },
        },
        pickupStop: { select: { name: true } },
        dropoffStop: { select: { name: true } },
      },
      orderBy: {
        ride: {
          departureDate: 'desc',
        },
      },
    });

    // Hide driver phone unless confirmed
    const ridesAsPassenger = participations.map((p) => ({
      ...p.ride,
      participationStatus: p.status,
      seatsRequested: p.seatsRequested,
      pickupName: p.pickupStop?.name ?? null,
      dropoffName: p.dropoffStop?.name ?? null,
      quotedPrice: p.quotedPrice,
      driver: {
        ...p.ride.driver,
        phone: p.status === ParticipantStatus.CONFIRMED ? p.ride.driver.phone : null,
      },
    }));

    // User's ride requests
    const rideRequests = await prisma.rideRequest.findMany({
      where: {
        requesterId: userId,
        status: { not: RequestStatus.CANCELLED },
      },
      include: {
        fulfilledByRide: {
          select: {
            id: true,
            origin: true,
            destination: true,
            departureDate: true,
            departureTime: true,
          },
        },
      },
      orderBy: {
        preferredDate: 'desc',
      },
    });

    res.json({
      driving: ridesAsDriver,
      riding: ridesAsPassenger,
      requests: rideRequests,
    });
  } catch (error) {
    console.error('Get my rides error:', error);
    res.status(500).json({ error: 'Failed to get rides' });
  }
});

// GET /users/:id - Get public profile of another user
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        name: true,
        classYear: true,
        major: true,
        pronouns: true,
        isVerified: true,
        avatarUrl: true,
        createdAt: true,
        // Count stats
        _count: {
          select: {
            ridesAsDriver: {
              where: { status: RideStatus.COMPLETED },
            },
          },
        },
      },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ 
      user: {
        ...user,
        ridesCompleted: user._count.ridesAsDriver,
        _count: undefined,
      }
    });
  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Failed to get user' });
  }
});

export default router;
