import express, { Router, Response } from 'express';
import { z } from 'zod';
import { put, del } from '@vercel/blob';
import { PrismaClient, OfferStatus, ParticipantStatus, RideStatus, RequestStatus } from '@prisma/client';
import { timeZone } from '../services/validation.js';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { IMAGE_TYPES, imageTypeOf } from '../services/images.js';
import { consume, tooMany, LIMITS } from '../services/rateLimit.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schema for profile updates
const updateProfileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  phone: z.string().max(20).optional().nullable(),
  classYear: z.number().int().min(2020).max(2030).optional().nullable(),
  major: z.string().max(100).optional().nullable(),
  pronouns: z.string().max(50).optional().nullable(),
  emailNotifications: z.boolean().optional(),
  timeZone: timeZone.optional(),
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
        emailNotifications: true,
        timeZone: true,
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

// PUT /users/me/avatar - Replace the profile photo. The image goes to Vercel Blob;
// the database only keeps its URL.
router.put(
  '/me/avatar',
  express.raw({ type: Object.keys(IMAGE_TYPES), limit: MAX_AVATAR_BYTES }),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const prisma: PrismaClient = req.app.locals.prisma;
      const body = req.body;
      const type = imageTypeOf(req.headers['content-type'], body);
      if (!type) {
        return res.status(400).json({ error: 'Upload a JPEG, PNG, or WebP photo.' });
      }

      const userId = req.user!.id;
      const hit = await consume(prisma, `avatar:${userId}`, LIMITS.avatarUpload);
      if (!hit.allowed) {
        return tooMany(res, hit.retryAfterSec, 'You’ve changed your photo a lot recently. Try again later.');
      }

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
        emailNotifications: true,
        timeZone: true,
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

    // User's ride requests, with the offers still waiting on an answer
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
            timeZone: true,
          },
        },
        offers: {
          where: { status: OfferStatus.PENDING },
          include: {
            ride: {
              select: {
                id: true,
                origin: true,
                destination: true,
                departureDate: true,
                departureTime: true,
            timeZone: true,
                availableSeats: true,
              },
            },
            driver: {
              select: {
                id: true,
                name: true,
                isVerified: true,
                avatarUrl: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: {
        preferredDate: 'desc',
      },
    });

    // Offers the user made as a driver that the requester hasn't answered yet
    const offersMade = await prisma.rideOffer.findMany({
      where: { driverId: userId, status: OfferStatus.PENDING },
      include: {
        ride: {
          select: {
            id: true,
            origin: true,
            destination: true,
            departureDate: true,
            departureTime: true,
            timeZone: true,
          },
        },
        request: {
          select: {
            id: true,
            origin: true,
            destination: true,
            preferredDate: true,
            requester: {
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
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      driving: ridesAsDriver,
      riding: ridesAsPassenger,
      requests: rideRequests,
      offersMade,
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
