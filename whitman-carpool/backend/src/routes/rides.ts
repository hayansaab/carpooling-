import { Router, Response } from 'express';
import { z } from 'zod';
import { PrismaClient, RideStatus, ParticipantStatus } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schemas
const createRideSchema = z.object({
  origin: z.string().min(2),
  destination: z.string().min(2),
  departureDate: z.string().transform((str) => new Date(str)),
  departureTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  totalSeats: z.number().int().min(1).max(10),
  contributionAmount: z.number().min(0).optional(),
  notes: z.string().max(500).optional(),
  estimatedMiles: z.number().min(0).optional(),
});

const claimSeatSchema = z.object({
  seatsRequested: z.number().int().min(1).max(4).default(1),
});

const updateClaimSchema = z.object({
  status: z.enum(['CONFIRMED', 'REJECTED']),
});

// GET /rides - List all rides with filters
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Cleanup past rides: remove from the database
    try {
      const pastRides = await prisma.ride.findMany({
        where: { departureDate: { lt: today } },
        select: { id: true }
      });
      
      if (pastRides.length > 0) {
        const pastRideIds = pastRides.map((r: { id: string }) => r.id);
        
        // Nullify relations that restrict deletion
        await prisma.rideRequest.updateMany({
          where: { fulfilledByRideId: { in: pastRideIds } },
          data: { fulfilledByRideId: null, status: 'OPEN' }
        });
        
        await prisma.report.updateMany({
          where: { reportedRideId: { in: pastRideIds } },
          data: { reportedRideId: null }
        });
        
        // Delete the past rides (RideParticipant has cascade delete)
        await prisma.ride.deleteMany({
          where: { id: { in: pastRideIds } }
        });
      }
    } catch (cleanupError) {
      console.error('Failed to cleanup past rides:', cleanupError);
    }

    const { origin, destination, dateFrom, dateTo, status } = req.query;

    const where: any = {
      status: status === 'all' ? undefined : RideStatus.ACTIVE,
      departureDate: { gte: today }, // Ensure we don't return past rides
    };

    if (origin) {
      where.origin = { contains: origin as string, mode: 'insensitive' };
    }
    if (destination) {
      where.destination = { contains: destination as string, mode: 'insensitive' };
    }
    if (dateFrom) {
      where.departureDate = { ...where.departureDate, gte: new Date(dateFrom as string) };
    }
    if (dateTo) {
      where.departureDate = { ...where.departureDate, lte: new Date(dateTo as string) };
    }

    const rides = await prisma.ride.findMany({
      where,
      include: {
        driver: {
          select: {
            id: true,
            name: true,
            classYear: true,
            major: true,
            pronouns: true,
            isVerified: true,
  
          },
        },
        participants: {
          where: {
            status: ParticipantStatus.CONFIRMED,
          },
          select: {
            seatsRequested: true,
          },
        },
      },
      orderBy: {
        departureDate: 'asc',
      },
    });

    // Transform to include confirmed seats count
    const ridesWithCounts = rides.map((ride) => ({
      ...ride,
      confirmedSeats: ride.participants.reduce((sum, p) => sum + p.seatsRequested, 0),
      participants: undefined, // Don't expose participant details in list
    }));

    res.json({ rides: ridesWithCounts });
  } catch (error) {
    console.error('List rides error:', error);
    res.status(500).json({ error: 'Failed to list rides' });
  }
});

// POST /rides - Create a new ride offer
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = createRideSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const data = validation.data;

    const ride = await prisma.ride.create({
      data: {
        driverId: req.user!.id,
        origin: data.origin,
        destination: data.destination,
        departureDate: data.departureDate,
        departureTime: data.departureTime,
        totalSeats: data.totalSeats,
        availableSeats: data.totalSeats,
        contributionAmount: data.contributionAmount,
        notes: data.notes,
        estimatedMiles: data.estimatedMiles,
      },
      include: {
        driver: {
          select: {
            id: true,
            name: true,
            isVerified: true,
          },
        },
      },
    });

    res.status(201).json({ ride });
  } catch (error) {
    console.error('Create ride error:', error);
    res.status(500).json({ error: 'Failed to create ride' });
  }
});

// GET /rides/:id - Get ride details
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const ride = await prisma.ride.findUnique({
      where: { id: req.params.id },
      include: {
        driver: {
          select: {
            id: true,
            name: true,
            classYear: true,
            major: true,
            pronouns: true,
            isVerified: true,
            phone: true, // Will filter below
          },
        },
        participants: {
          include: {
            passenger: {
              select: {
                id: true,
                name: true,
                classYear: true,
                pronouns: true,
                isVerified: true,
                phone: true, // Will filter below
              },
            },
          },
        },
      },
    });

    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    const isDriver = ride.driverId === req.user!.id;
    const userParticipation = ride.participants.find(
      (p) => p.passengerId === req.user!.id
    );
    const isConfirmedPassenger = userParticipation?.status === ParticipantStatus.CONFIRMED;

    // Only show phone numbers if user is driver or confirmed passenger
    const shouldShowContacts = isDriver || isConfirmedPassenger;

    // Transform to hide sensitive info
    const transformedRide = {
      ...ride,
      driver: {
        ...ride.driver,
        phone: shouldShowContacts ? ride.driver.phone : null,
      },
      participants: isDriver
        ? ride.participants.map((p) => ({
          ...p,
          passenger: {
            ...p.passenger,
            phone: p.passenger.phone, // Driver can see phone for all requests (pending or confirmed)
          },
        }))
        : ride.participants
          .filter((p) => p.status === ParticipantStatus.CONFIRMED)
          .map((p) => ({
            ...p,
            passenger: {
              ...p.passenger,
              phone: shouldShowContacts ? p.passenger.phone : null,
            },
          })),
      isDriver,
      userParticipation: userParticipation
        ? { status: userParticipation.status, seatsRequested: userParticipation.seatsRequested }
        : null,
    };

    res.json({ ride: transformedRide });
  } catch (error) {
    console.error('Get ride error:', error);
    res.status(500).json({ error: 'Failed to get ride' });
  }
});

// POST /rides/:id/claim - Claim a seat on a ride
router.post('/:id/claim', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = claimSeatSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const { seatsRequested } = validation.data;
    const rideId = req.params.id;
    const passengerId = req.user!.id;

    // Get ride and check availability
    const ride = await prisma.ride.findUnique({
      where: { id: rideId },
      include: {
        participants: {
          where: {
            passengerId,
          },
        },
      },
    });

    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.status !== RideStatus.ACTIVE) {
      return res.status(400).json({ error: 'Ride is no longer active' });
    }

    if (ride.driverId === passengerId) {
      return res.status(400).json({ error: 'Cannot claim your own ride' });
    }

    if (ride.participants.length > 0) {
      return res.status(400).json({ error: 'You have already requested this ride' });
    }

    if (ride.availableSeats < seatsRequested) {
      return res.status(400).json({ error: 'Not enough seats available' });
    }

    // Create participation request
    const participant = await prisma.rideParticipant.create({
      data: {
        rideId,
        passengerId,
        seatsRequested,
        status: ParticipantStatus.PENDING,
      },
      include: {
        passenger: {
          select: {
            id: true,
            name: true,
            isVerified: true,
          },
        },
      },
    });

    res.status(201).json({
      message: 'Seat request submitted',
      participant
    });
  } catch (error) {
    console.error('Claim seat error:', error);
    res.status(500).json({ error: 'Failed to claim seat' });
  }
});

// PATCH /rides/:id/claims/:claimId - Accept or reject a seat claim
router.patch('/:id/claims/:claimId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = updateClaimSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const { status } = validation.data;
    const { id: rideId, claimId } = req.params;

    // Verify user is the driver
    const ride = await prisma.ride.findUnique({
      where: { id: rideId },
    });

    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.driverId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the driver can manage claims' });
    }

    // Get the claim
    const claim = await prisma.rideParticipant.findUnique({
      where: { id: claimId },
    });

    if (!claim || claim.rideId !== rideId) {
      return res.status(404).json({ error: 'Claim not found' });
    }

    if (claim.status !== ParticipantStatus.PENDING) {
      return res.status(400).json({ error: 'Claim has already been processed' });
    }

    // If confirming, check seats and update available count
    if (status === 'CONFIRMED') {
      if (ride.availableSeats < claim.seatsRequested) {
        return res.status(400).json({ error: 'Not enough seats available' });
      }

      await prisma.$transaction([
        prisma.rideParticipant.update({
          where: { id: claimId },
          data: { status: ParticipantStatus.CONFIRMED },
        }),
        prisma.ride.update({
          where: { id: rideId },
          data: { availableSeats: ride.availableSeats - claim.seatsRequested },
        }),
      ]);
    } else {
      await prisma.rideParticipant.update({
        where: { id: claimId },
        data: { status: ParticipantStatus.REJECTED },
      });
    }

    res.json({ message: `Claim ${status.toLowerCase()}` });
  } catch (error) {
    console.error('Update claim error:', error);
    res.status(500).json({ error: 'Failed to update claim' });
  }
});

// DELETE /rides/:id/claims - Cancel a passenger's own claim
router.delete('/:id/claims', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const rideId = req.params.id;
    const passengerId = req.user!.id;

    // Find the claim
    const claim = await prisma.rideParticipant.findFirst({
      where: {
        rideId,
        passengerId,
      },
    });

    if (!claim) {
      return res.status(404).json({ error: 'Claim not found' });
    }

    if (claim.status === ParticipantStatus.CANCELLED) {
      return res.status(400).json({ error: 'Claim is already cancelled' });
    }

    // If it was confirmed, we should return the seats back to available
    if (claim.status === ParticipantStatus.CONFIRMED) {
      await prisma.$transaction([
        prisma.rideParticipant.delete({
          where: { id: claim.id },
        }),
        prisma.ride.update({
          where: { id: rideId },
          data: { availableSeats: { increment: claim.seatsRequested } },
        }),
      ]);
    } else {
      // Just delete the pending/rejected claim
      await prisma.rideParticipant.delete({
        where: { id: claim.id },
      });
    }

    res.json({ message: 'Claim cancelled successfully' });
  } catch (error) {
    console.error('Cancel claim error:', error);
    res.status(500).json({ error: 'Failed to cancel claim' });
  }
});

// DELETE /rides/:id - Cancel a ride (driver only)
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const ride = await prisma.ride.findUnique({
      where: { id: req.params.id },
    });

    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.driverId !== req.user!.id && !req.user!.isAdmin) {
      return res.status(403).json({ error: 'Only the driver can cancel this ride' });
    }

    await prisma.ride.update({
      where: { id: req.params.id },
      data: { status: RideStatus.CANCELLED },
    });

    res.json({ message: 'Ride cancelled' });
  } catch (error) {
    console.error('Cancel ride error:', error);
    res.status(500).json({ error: 'Failed to cancel ride' });
  }
});

export default router;
