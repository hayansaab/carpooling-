import { Router, Response } from 'express';
import { z } from 'zod';
import { PrismaClient, RequestStatus, RideStatus } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { dateQuery, dateString } from '../services/validation.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schemas
const createRequestSchema = z.object({
  origin: z.string().min(2).max(200),
  destination: z.string().min(2).max(200),
  preferredDate: dateString,
  flexibleDates: z.string().max(200).optional(),
  notes: z.string().max(500).optional(),
});

const offerSchema = z.object({
  rideId: z.string().uuid(),
});

// GET /ride-requests - List all open ride requests
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const { destination } = req.query;
    const dateFrom = dateQuery(req.query.dateFrom);
    const dateTo = dateQuery(req.query.dateTo);
    if (dateFrom === null || dateTo === null) {
      return res.status(400).json({ error: 'Invalid date' });
    }

    const where: any = {
      status: RequestStatus.OPEN,
    };

    if (typeof destination === 'string' && destination) {
      where.destination = { contains: destination, mode: 'insensitive' };
    }
    if (dateFrom) {
      where.preferredDate = { ...where.preferredDate, gte: dateFrom };
    }
    if (dateTo) {
      where.preferredDate = { ...where.preferredDate, lte: dateTo };
    }

    const requests = await prisma.rideRequest.findMany({
      where,
      include: {
        requester: {
          select: {
            id: true,
            name: true,
            classYear: true,
            isVerified: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: {
        preferredDate: 'asc',
      },
    });

    res.json({ requests });
  } catch (error) {
    console.error('List ride requests error:', error);
    res.status(500).json({ error: 'Failed to list ride requests' });
  }
});

// POST /ride-requests - Create a new ride request
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    if (!req.user!.avatarUrl) {
      return res.status(403).json({ error: 'Add a profile photo before requesting a ride' });
    }

    const validation = createRequestSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ 
        error: 'Validation failed', 
        details: validation.error.errors 
      });
    }

    const data = validation.data;

    const rideRequest = await prisma.rideRequest.create({
      data: {
        requesterId: req.user!.id,
        origin: data.origin,
        destination: data.destination,
        preferredDate: data.preferredDate,
        flexibleDates: data.flexibleDates,
        notes: data.notes,
      },
      include: {
        requester: {
          select: {
            id: true,
            name: true,
            isVerified: true,
            avatarUrl: true,
          },
        },
      },
    });

    res.status(201).json({ request: rideRequest });
  } catch (error) {
    console.error('Create ride request error:', error);
    res.status(500).json({ error: 'Failed to create ride request' });
  }
});

// GET /ride-requests/:id - Get a specific ride request
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const request = await prisma.rideRequest.findUnique({
      where: { id: req.params.id },
      include: {
        requester: {
          select: {
            id: true,
            name: true,
            classYear: true,
            major: true,
            pronouns: true,
            isVerified: true,
            avatarUrl: true,
          },
        },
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
    });

    if (!request) {
      return res.status(404).json({ error: 'Ride request not found' });
    }

    res.json({ request });
  } catch (error) {
    console.error('Get ride request error:', error);
    res.status(500).json({ error: 'Failed to get ride request' });
  }
});

// POST /ride-requests/:id/offer - Driver offers to fulfill a request
router.post('/:id/offer', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = offerSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const { rideId } = validation.data;

    if (!req.user!.avatarUrl) {
      return res.status(403).json({ error: 'Add a profile photo before offering rides' });
    }

    // Get the request
    const request = await prisma.rideRequest.findUnique({
      where: { id: req.params.id },
    });

    if (!request) {
      return res.status(404).json({ error: 'Ride request not found' });
    }

    if (request.status !== RequestStatus.OPEN) {
      return res.status(400).json({ error: 'Request is no longer open' });
    }

    if (request.requesterId === req.user!.id) {
      return res.status(400).json({ error: 'Cannot offer a ride on your own request' });
    }

    // Get the ride and verify ownership
    const ride = await prisma.ride.findUnique({
      where: { id: rideId },
    });

    if (!ride) {
      return res.status(404).json({ error: 'Ride not found' });
    }

    if (ride.driverId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the driver can offer their ride' });
    }

    const cutoff = new Date();
    cutoff.setUTCHours(0, 0, 0, 0);
    cutoff.setUTCDate(cutoff.getUTCDate() - 1);
    if (ride.status !== RideStatus.ACTIVE || ride.departureDate < cutoff) {
      return res.status(400).json({ error: 'That ride is no longer active' });
    }

    // One ride can't sweep up more requests than it has seats
    const linked = await prisma.rideRequest.count({ where: { fulfilledByRideId: ride.id } });
    if (linked >= ride.totalSeats) {
      return res.status(400).json({ error: 'This ride already fills as many requests as it has seats' });
    }

    // Link the request to the ride
    const updated = await prisma.rideRequest.updateMany({
      where: { id: request.id, status: RequestStatus.OPEN },
      data: {
        status: RequestStatus.FULFILLED,
        fulfilledByRideId: ride.id,
      },
    });
    if (updated.count === 0) {
      return res.status(400).json({ error: 'Request is no longer open' });
    }

    res.json({ message: 'Ride offered successfully' });
  } catch (error) {
    console.error('Offer ride error:', error);
    res.status(500).json({ error: 'Failed to offer ride' });
  }
});

// POST /ride-requests/:id/reopen - Requester puts a matched request back on the board
router.post('/:id/reopen', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const request = await prisma.rideRequest.findUnique({
      where: { id: req.params.id },
    });

    if (!request) {
      return res.status(404).json({ error: 'Ride request not found' });
    }

    if (request.requesterId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the requester can reopen this request' });
    }

    if (request.status !== RequestStatus.FULFILLED) {
      return res.status(400).json({ error: 'Only matched requests can be reopened' });
    }

    await prisma.rideRequest.update({
      where: { id: request.id },
      data: { status: RequestStatus.OPEN, fulfilledByRideId: null },
    });

    res.json({ message: 'Request reopened' });
  } catch (error) {
    console.error('Reopen request error:', error);
    res.status(500).json({ error: 'Failed to reopen request' });
  }
});

// DELETE /ride-requests/:id - Cancel a ride request
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const request = await prisma.rideRequest.findUnique({
      where: { id: req.params.id },
    });

    if (!request) {
      return res.status(404).json({ error: 'Ride request not found' });
    }

    if (request.requesterId !== req.user!.id && !req.user!.isAdmin) {
      return res.status(403).json({ error: 'Only the requester can cancel this request' });
    }

    await prisma.rideRequest.update({
      where: { id: req.params.id },
      data: { status: RequestStatus.CANCELLED },
    });

    res.json({ message: 'Request cancelled' });
  } catch (error) {
    console.error('Cancel request error:', error);
    res.status(500).json({ error: 'Failed to cancel request' });
  }
});

export default router;
