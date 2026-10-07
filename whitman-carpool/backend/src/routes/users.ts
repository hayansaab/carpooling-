import { Router, Response } from 'express';
import { z } from 'zod';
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
