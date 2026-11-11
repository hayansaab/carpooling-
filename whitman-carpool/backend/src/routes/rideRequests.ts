import { Router, Response } from 'express';
import { z } from 'zod';
import { OfferStatus, ParticipantStatus, Prisma, PrismaClient, RequestStatus, RideStatus } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { dateQuery, postDate } from '../services/validation.js';
import { notify, rideLabel } from '../services/notifications.js';
import { routePoints, seatsFree, segmentPrice } from '../services/segments.js';
import { afterModeratorRemoval, removalReason } from '../services/moderation.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schemas
const createRequestSchema = z.object({
  origin: z.string().min(2).max(200),
  destination: z.string().min(2).max(200),
  preferredDate: postDate,
  flexibleDates: z.string().max(200).optional(),
  notes: z.string().max(500).optional(),
});

const offerSchema = z.object({
  rideId: z.string().uuid(),
});

const segmentFields = { seatsRequested: true, pickupStopId: true, dropoffStopId: true };
const stopSelect = { id: true, name: true, milesFromOrigin: true, priceFromOrigin: true };

// Rides that left before yesterday (UTC) are past, matching the cleanup in rides.ts
function departureCutoff(): Date {
  const cutoff = new Date();
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - 1);
  return cutoff;
}

type Tx = Prisma.TransactionClient;

// Loads a ride with what seat math needs: its stops and everyone confirmed
// except `passengerId`, plus that passenger's own participation if any
async function loadSeats(db: Tx | PrismaClient, rideId: string, passengerId: string) {
  const ride = await db.ride.findUniqueOrThrow({
    where: { id: rideId },
    include: {
      participants: {
        where: { OR: [{ passengerId }, { status: ParticipantStatus.CONFIRMED }] },
        select: { ...segmentFields, passengerId: true, status: true },
      },
      stops: { select: stopSelect },
    },
  });
  const own = ride.participants.find((p) => p.passengerId === passengerId) ?? null;
  const others = ride.participants.filter((p) => p.passengerId !== passengerId && p.status === ParticipantStatus.CONFIRMED);
  return { ride, points: routePoints(ride, ride.stops), own, others };
}

// A matched request's requester holds a confirmed seat on the ride. Taking the
// request off that ride gives the seat back. Call inside a transaction.
async function releaseRequestSeat(tx: Tx, rideId: string, passengerId: string) {
  await tx.$queryRaw`SELECT "id" FROM "Ride" WHERE "id" = ${rideId} FOR UPDATE`;
  const { ride, points, own, others } = await loadSeats(tx, rideId, passengerId);
  if (own?.status !== ParticipantStatus.CONFIRMED) return;
  await tx.rideParticipant.delete({ where: { rideId_passengerId: { rideId, passengerId } } });
  await tx.ride.update({
    where: { id: rideId },
    data: { availableSeats: seatsFree(ride.totalSeats, points, others) },
  });
}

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
      requester: { disabledAt: null }, // Disabled members' requests drop out of browse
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
            timeZone: true,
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

    if (ride.status !== RideStatus.ACTIVE || ride.departureDate < departureCutoff()) {
      return res.status(400).json({ error: 'That ride is no longer active' });
    }

    // Accepting gives the requester a seat for the whole trip, so one has to be open
    const seats = await loadSeats(prisma, ride.id, request.requesterId);
    if (seats.own?.status === ParticipantStatus.CONFIRMED) {
      return res.status(400).json({ error: 'They already have a seat on this ride' });
    }
    if (seatsFree(ride.totalSeats, seats.points, seats.others) < 1) {
      return res.status(400).json({ error: 'This ride is already full' });
    }

    const existing = await prisma.rideOffer.findUnique({
      where: { requestId_rideId: { requestId: request.id, rideId: ride.id } },
    });
    if (existing) {
      return res.status(400).json({ error: 'You already offered this ride' });
    }

    // The requester decides; the request stays open until they accept
    try {
      await prisma.rideOffer.create({
        data: { requestId: request.id, rideId: ride.id, driverId: ride.driverId },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return res.status(400).json({ error: 'You already offered this ride' });
      }
      throw error;
    }

    await notify(prisma, req.user!.id, [{
      userId: request.requesterId,
      type: 'RIDE_OFFERED',
      message: `${req.user!.name} offered you a ride: ${rideLabel(ride)}`,
      link: '/my-rides?tab=requests',
    }]);

    res.json({ message: 'Offer sent' });
  } catch (error) {
    console.error('Offer ride error:', error);
    res.status(500).json({ error: 'Failed to offer ride' });
  }
});

// Thrown inside the accept transaction to roll back the offer update
class RequestClosed extends Error {}

// Loads an offer that belongs to the given request, with what notifications need
async function findOffer(prisma: PrismaClient, requestId: string, offerId: string) {
  const offer = await prisma.rideOffer.findUnique({
    where: { id: offerId },
    include: { request: true, ride: true },
  });
  return offer && offer.requestId === requestId ? offer : null;
}

// POST /ride-requests/:id/offers/:offerId/accept - Requester accepts a driver's offer
router.post('/:id/offers/:offerId/accept', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const offer = await findOffer(prisma, req.params.id, req.params.offerId);
    if (!offer) {
      return res.status(404).json({ error: 'Offer not found' });
    }

    if (offer.request.requesterId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the requester can accept offers' });
    }

    if (offer.status !== OfferStatus.PENDING) {
      return res.status(400).json({ error: 'This offer is no longer open' });
    }

    const result = await prisma.$transaction(async (tx) => {
      // Lock the ride so two acceptances can't both take its last slot
      await tx.$queryRaw`SELECT "id" FROM "Ride" WHERE "id" = ${offer.rideId} FOR UPDATE`;
      const { ride, points, own, others: confirmed } = await loadSeats(tx, offer.rideId, offer.request.requesterId);
      if (ride.status !== RideStatus.ACTIVE || ride.departureDate < departureCutoff()) {
        return { error: 'That ride is no longer active' };
      }
      if (own?.status === ParticipantStatus.CONFIRMED) return { error: 'You already have a seat on this ride' };
      if (seatsFree(ride.totalSeats, points, confirmed) < 1) return { error: 'That ride has already filled up' };

      const accepted = await tx.rideOffer.updateMany({
        where: { id: offer.id, status: OfferStatus.PENDING },
        data: { status: OfferStatus.ACCEPTED },
      });
      if (accepted.count === 0) return { error: 'This offer is no longer open' };

      const fulfilled = await tx.rideRequest.updateMany({
        where: { id: offer.requestId, status: RequestStatus.OPEN },
        data: { status: RequestStatus.FULFILLED, fulfilledByRideId: ride.id },
      });
      if (fulfilled.count === 0) throw new RequestClosed();

      // The requester becomes a confirmed passenger for the whole trip. They may
      // already have a pending, rejected or cancelled seat request on this ride.
      const seat = {
        seatsRequested: 1,
        pickupStopId: null,
        dropoffStopId: null,
        quotedPrice: segmentPrice(ride, points, 0, points.length - 1),
        status: ParticipantStatus.CONFIRMED,
      };
      await tx.rideParticipant.upsert({
        where: { rideId_passengerId: { rideId: ride.id, passengerId: offer.request.requesterId } },
        create: { rideId: ride.id, passengerId: offer.request.requesterId, ...seat },
        update: seat,
      });
      await tx.ride.update({
        where: { id: ride.id },
        data: { availableSeats: seatsFree(ride.totalSeats, points, [...confirmed, seat]) },
      });

      // Every other driver who offered is turned down
      const others = await tx.rideOffer.findMany({
        where: { requestId: offer.requestId, status: OfferStatus.PENDING },
        select: { driverId: true, ride: { select: { origin: true, destination: true, departureDate: true } } },
      });
      await tx.rideOffer.updateMany({
        where: { requestId: offer.requestId, status: OfferStatus.PENDING },
        data: { status: OfferStatus.DECLINED },
      });
      return { others };
    }).catch((error) => {
      if (error instanceof RequestClosed) return { error: 'Request is no longer open' };
      throw error;
    });

    if ('error' in result) {
      return res.status(400).json({ error: result.error });
    }

    await notify(prisma, req.user!.id, [
      {
        userId: offer.driverId,
        type: 'OFFER_ACCEPTED',
        message: `${req.user!.name} accepted your offer: ${rideLabel(offer.ride)}`,
        link: `/rides/${offer.rideId}`,
      },
      ...result.others.map((o) => ({
        userId: o.driverId,
        type: 'OFFER_DECLINED' as const,
        message: `${req.user!.name} went with another driver, so your offer (${rideLabel(o.ride)}) was declined`,
        link: '/my-rides?tab=driving',
      })),
    ]);

    res.json({ message: 'Offer accepted' });
  } catch (error) {
    console.error('Accept offer error:', error);
    res.status(500).json({ error: 'Failed to accept offer' });
  }
});

// POST /ride-requests/:id/offers/:offerId/decline - Requester declines a driver's offer
router.post('/:id/offers/:offerId/decline', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const offer = await findOffer(prisma, req.params.id, req.params.offerId);
    if (!offer) {
      return res.status(404).json({ error: 'Offer not found' });
    }

    if (offer.request.requesterId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the requester can decline offers' });
    }

    const declined = await prisma.rideOffer.updateMany({
      where: { id: offer.id, status: OfferStatus.PENDING },
      data: { status: OfferStatus.DECLINED },
    });
    if (declined.count === 0) {
      return res.status(400).json({ error: 'This offer is no longer open' });
    }

    await notify(prisma, req.user!.id, [{
      userId: offer.driverId,
      type: 'OFFER_DECLINED',
      message: `${req.user!.name} declined your offer: ${rideLabel(offer.ride)}`,
      link: '/my-rides?tab=driving',
    }]);

    res.json({ message: 'Offer declined' });
  } catch (error) {
    console.error('Decline offer error:', error);
    res.status(500).json({ error: 'Failed to decline offer' });
  }
});

// DELETE /ride-requests/:id/offers/:offerId - Driver withdraws an offer
router.delete('/:id/offers/:offerId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const offer = await findOffer(prisma, req.params.id, req.params.offerId);
    if (!offer) {
      return res.status(404).json({ error: 'Offer not found' });
    }

    if (offer.driverId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the driver can withdraw this offer' });
    }

    const withdrawn = await prisma.rideOffer.updateMany({
      where: { id: offer.id, status: OfferStatus.PENDING },
      data: { status: OfferStatus.WITHDRAWN },
    });
    if (withdrawn.count === 0) {
      return res.status(400).json({ error: 'This offer is no longer open' });
    }

    await notify(prisma, req.user!.id, [{
      userId: offer.request.requesterId,
      type: 'OFFER_WITHDRAWN',
      message: `${req.user!.name} withdrew their offer: ${rideLabel(offer.ride)}`,
      link: '/my-rides?tab=requests',
    }]);

    res.json({ message: 'Offer withdrawn' });
  } catch (error) {
    console.error('Withdraw offer error:', error);
    res.status(500).json({ error: 'Failed to withdraw offer' });
  }
});

// POST /ride-requests/:id/reopen - Requester puts a matched request back on the board
router.post('/:id/reopen', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const request = await prisma.rideRequest.findUnique({
      where: { id: req.params.id },
      include: { fulfilledByRide: true },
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

    const reopened = await prisma.$transaction(async (tx) => {
      const updated = await tx.rideRequest.updateMany({
        where: { id: request.id, status: RequestStatus.FULFILLED },
        data: { status: RequestStatus.OPEN, fulfilledByRideId: null },
      });
      if (updated.count === 0) return false;
      await tx.rideOffer.updateMany({
        where: { requestId: request.id, status: OfferStatus.ACCEPTED },
        data: { status: OfferStatus.WITHDRAWN },
      });
      // The seat they were given goes back to the ride
      if (request.fulfilledByRideId) {
        await releaseRequestSeat(tx, request.fulfilledByRideId, request.requesterId);
      }
      return true;
    });
    if (!reopened) {
      return res.status(400).json({ error: 'Only matched requests can be reopened' });
    }

    const ride = request.fulfilledByRide;
    if (ride) {
      await notify(prisma, req.user!.id, [{
        userId: ride.driverId,
        type: 'REQUEST_REOPENED',
        message: `${req.user!.name} is no longer riding with you on ${rideLabel(ride)}`,
        link: `/rides/${ride.id}`,
      }]);
    }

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
      include: {
        requester: { select: { name: true } },
        fulfilledByRide: true,
        offers: { where: { status: OfferStatus.PENDING }, include: { ride: true } },
      },
    });

    if (!request) {
      return res.status(404).json({ error: 'Ride request not found' });
    }

    const isRequester = request.requesterId === req.user!.id;
    if (!isRequester && !req.user!.isAdmin) {
      return res.status(403).json({ error: 'Only the requester can cancel this request' });
    }
    const moderation = isRequester ? null : removalReason(req.body);
    if (moderation && 'error' in moderation) return res.status(400).json({ error: moderation.error });

    if (request.status === RequestStatus.CANCELLED) {
      return res.status(400).json({ error: 'Request is already cancelled' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.rideRequest.update({
        where: { id: req.params.id },
        data: { status: RequestStatus.CANCELLED },
      });
      await tx.rideOffer.updateMany({
        where: { requestId: request.id, status: OfferStatus.PENDING },
        data: { status: OfferStatus.DECLINED },
      });
      // A matched request's seat goes back to the ride
      if (request.status === RequestStatus.FULFILLED && request.fulfilledByRideId) {
        await releaseRequestSeat(tx, request.fulfilledByRideId, request.requesterId);
      }
    });

    // Drivers who were matched or waiting on an answer
    const name = request.requester.name;
    const rides = [
      ...(request.status === RequestStatus.FULFILLED && request.fulfilledByRide ? [request.fulfilledByRide] : []),
      ...request.offers.map((o) => o.ride),
    ];
    await notify(prisma, req.user!.id, rides.map((ride) => ({
      userId: ride.driverId,
      type: 'REQUEST_CANCELLED' as const,
      message: moderation
        ? `${name}'s ride request (${rideLabel(ride)}) was removed by a moderator`
        : `${name} cancelled their ride request (${rideLabel(ride)})`,
      link: '/my-rides?tab=driving',
    })));
    if (moderation) {
      await afterModeratorRemoval(prisma, req.user!.id, {
        ownerId: request.requesterId, what: `ride request to ${request.destination}`, reason: moderation.reason,
        link: '/my-rides?tab=requests', target: { reportedRequestId: request.id },
      });
    }

    res.json({ message: 'Request cancelled' });
  } catch (error) {
    console.error('Cancel request error:', error);
    res.status(500).json({ error: 'Failed to cancel request' });
  }
});

export default router;
