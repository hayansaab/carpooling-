import { Router, Response } from 'express';
import { z } from 'zod';
import { PrismaClient, RideStatus, ParticipantStatus, RequestStatus, OfferStatus } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { participantRange, placeMatches, routePoints, seatsFree, segmentPrice } from '../services/segments.js';
import { consume } from '../services/rateLimit.js';
import { notify, rideLabel } from '../services/notifications.js';
import { dateQuery, postDate, timeZone } from '../services/validation.js';
import { afterModeratorRemoval, removalReason } from '../services/moderation.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schemas
const MAX_SEATS = 65;

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);

const stopSchema = z.object({
  name: z.string().min(1).max(120),
  lat: latitude,
  lng: longitude,
  milesFromOrigin: z.number().min(0),
  priceFromOrigin: z.number().min(0).optional(),
});

const createRideSchema = z
  .object({
    origin: z.string().min(2).max(200),
    destination: z.string().min(2).max(200),
    departureDate: postDate,
    departureTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
    timeZone: timeZone.optional(), // Defaults to the driver's zone, then campus time
    totalSeats: z.number().int().min(1).max(MAX_SEATS),
    contributionAmount: z.number().min(0).optional(),
    minContribution: z.number().min(0).optional(),
    notes: z.string().max(500).optional(),
    estimatedMiles: z.number().min(0).optional(),
    originLat: latitude.optional(),
    originLng: longitude.optional(),
    destinationLat: latitude.optional(),
    destinationLng: longitude.optional(),
    routeGeometry: z.array(z.tuple([longitude, latitude])).max(5000).optional(),
    stops: z.array(stopSchema).max(30).default([]),
  })
  .superRefine((ride, ctx) => {
    if (ride.minContribution != null && ride.contributionAmount != null && ride.minContribution > ride.contributionAmount) {
      ctx.addIssue({ code: 'custom', path: ['minContribution'], message: 'Minimum can’t be more than the full-trip contribution' });
    }
    if (ride.stops.length > 0 && ride.estimatedMiles == null) {
      ctx.addIssue({ code: 'custom', path: ['stops'], message: 'Stops need a routed trip distance' });
    }
    const sorted = [...ride.stops].sort((a, b) => a.milesFromOrigin - b.milesFromOrigin);
    let lastPrice = 0;
    sorted.forEach((stop) => {
      if (ride.estimatedMiles != null && stop.milesFromOrigin >= ride.estimatedMiles) {
        ctx.addIssue({ code: 'custom', path: ['stops'], message: `${stop.name} isn’t before the destination` });
      }
      if (stop.priceFromOrigin == null) return;
      if (ride.contributionAmount != null && stop.priceFromOrigin > ride.contributionAmount) {
        ctx.addIssue({ code: 'custom', path: ['stops'], message: `${stop.name} costs more than the full trip` });
      }
      if (stop.priceFromOrigin < lastPrice) {
        ctx.addIssue({ code: 'custom', path: ['stops'], message: `${stop.name} costs less than an earlier stop` });
      }
      lastPrice = stop.priceFromOrigin;
    });
  });

const claimSeatSchema = z.object({
  seatsRequested: z.number().int().min(1).max(4).default(1),
  // Null or missing means the ride's own origin / destination.
  pickupStopId: z.string().uuid().nullish(),
  dropoffStopId: z.string().uuid().nullish(),
});

const stopSelect = { id: true, name: true, lat: true, lng: true, milesFromOrigin: true, priceFromOrigin: true };
const segmentFields = { seatsRequested: true, pickupStopId: true, dropoffStopId: true };

const updateClaimSchema = z.object({
  status: z.enum(['CONFIRMED', 'REJECTED']),
});

// GET /rides - List all rides with filters
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Cleanup rides that left before yesterday (UTC, so no timezone deletes today's rides early),
    // at most once an hour across all instances. Reported rides are kept for moderators.
    try {
      const { allowed } = await consume(prisma, 'cleanup:past-rides', { limit: 1, windowSec: 60 * 60 });
      const cutoff = new Date();
      cutoff.setUTCHours(0, 0, 0, 0);
      cutoff.setUTCDate(cutoff.getUTCDate() - 1);
      const pastRides = allowed
        ? await prisma.ride.findMany({
            where: { departureDate: { lt: cutoff }, reports: { none: {} } },
            select: { id: true }
          })
        : [];

      if (pastRides.length > 0) {
        const pastRideIds = pastRides.map((r: { id: string }) => r.id);

        // Nullify relations that restrict deletion
        await prisma.rideRequest.updateMany({
          where: { fulfilledByRideId: { in: pastRideIds } },
          data: { fulfilledByRideId: null, status: 'OPEN' }
        });

        // Delete the past rides (RideParticipant has cascade delete)
        await prisma.ride.deleteMany({
          where: { id: { in: pastRideIds } }
        });
      }
    } catch (cleanupError) {
      console.error('Failed to cleanup past rides:', cleanupError);
    }

    const { origin, destination, status } = req.query;
    const dateFrom = dateQuery(req.query.dateFrom);
    const dateTo = dateQuery(req.query.dateTo);
    if (dateFrom === null || dateTo === null) {
      return res.status(400).json({ error: 'Invalid date' });
    }

    const where: any = {
      status: status === 'all' ? undefined : RideStatus.ACTIVE,
      departureDate: { gte: today }, // Ensure we don't return past rides
      driver: { disabledAt: null }, // Disabled members' rides drop out of browse
    };

    // Origin and destination are matched in code below, since a ride can
    // match through any stop along its route.
    if (dateFrom) {
      where.departureDate = { ...where.departureDate, gte: dateFrom };
    }
    if (dateTo) {
      where.departureDate = { ...where.departureDate, lte: dateTo };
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
            avatarUrl: true,
  
          },
        },
        participants: {
          where: {
            status: ParticipantStatus.CONFIRMED,
          },
          select: segmentFields,
        },
        stops: { select: stopSelect, orderBy: { milesFromOrigin: 'asc' } },
      },
      orderBy: {
        departureDate: 'asc',
      },
    });

    const originQuery = typeof origin === 'string' ? origin.trim() : '';
    const destinationQuery = typeof destination === 'string' ? destination.trim() : '';

    const matches = rides.flatMap((ride) => {
      const points = routePoints(ride, ride.stops);
      const last = points.length - 1;

      // Earliest matching pickup, then the first matching dropoff after it.
      const from = originQuery ? points.findIndex((pt, i) => i < last && placeMatches(pt.name, originQuery)) : 0;
      if (from < 0) return [];
      const to = destinationQuery
        ? points.findIndex((pt, i) => i > from && placeMatches(pt.name, destinationQuery))
        : last;
      if (to < 0) return [];

      const { participants, routeGeometry, ...rest } = ride;
      const partial = from !== 0 || to !== last;
      return [
        {
          ...rest,
          confirmedSeats: participants.reduce((sum, p) => sum + p.seatsRequested, 0),
          // The part of the route that matched the search, when it isn't the whole trip.
          segment: partial
            ? {
                pickupStopId: points[from].stopId,
                dropoffStopId: points[to].stopId,
                pickupName: points[from].name,
                dropoffName: points[to].name,
                miles: Math.round(points[to].miles - points[from].miles),
                price: segmentPrice(ride, points, from, to),
                seatsAvailable: ride.status === RideStatus.ACTIVE ? seatsFree(ride.totalSeats, points, participants, from, to) : 0,
              }
            : null,
        },
      ];
    });

    res.json({ rides: matches });
  } catch (error) {
    console.error('List rides error:', error);
    res.status(500).json({ error: 'Failed to list rides' });
  }
});

// POST /rides - Create a new ride offer
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    if (!req.user!.avatarUrl) {
      return res.status(403).json({ error: 'Add a profile photo before posting a ride' });
    }

    const validation = createRideSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const data = validation.data;
    const driverZone = data.timeZone ? null : (await prisma.user.findUnique({ where: { id: req.user!.id }, select: { timeZone: true } }))?.timeZone;

    const ride = await prisma.ride.create({
      data: {
        driverId: req.user!.id,
        origin: data.origin,
        destination: data.destination,
        departureDate: data.departureDate,
        departureTime: data.departureTime,
        timeZone: data.timeZone ?? driverZone ?? 'America/Los_Angeles',
        totalSeats: data.totalSeats,
        availableSeats: data.totalSeats,
        contributionAmount: data.contributionAmount,
        notes: data.notes,
        estimatedMiles: data.estimatedMiles,
        minContribution: data.contributionAmount != null ? data.minContribution : undefined,
        originLat: data.originLat,
        originLng: data.originLng,
        destinationLat: data.destinationLat,
        destinationLng: data.destinationLng,
        routeGeometry: data.routeGeometry,
        stops: {
          create: data.stops.map((stop) => ({
            name: stop.name,
            lat: stop.lat,
            lng: stop.lng,
            milesFromOrigin: stop.milesFromOrigin,
            priceFromOrigin: data.contributionAmount != null ? stop.priceFromOrigin : undefined,
          })),
        },
      },
      include: {
        driver: {
          select: {
            id: true,
            name: true,
            isVerified: true,
            avatarUrl: true,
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
            avatarUrl: true,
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
                avatarUrl: true,
                phone: true, // Will filter below
              },
            },
            pickupStop: { select: { name: true } },
            dropoffStop: { select: { name: true } },
          },
        },
        stops: { select: stopSelect, orderBy: { milesFromOrigin: 'asc' } },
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
        ? {
          status: userParticipation.status,
          seatsRequested: userParticipation.seatsRequested,
          pickupStopId: userParticipation.pickupStopId,
          dropoffStopId: userParticipation.dropoffStopId,
          pickupStop: userParticipation.pickupStop,
          dropoffStop: userParticipation.dropoffStop,
          quotedPrice: userParticipation.quotedPrice,
        }
        : null,
      // Each place on the route with its contribution from the origin and the
      // seats still open on the stretch that leaves it.
      points: (() => {
        const points = routePoints(ride, ride.stops);
        const confirmed = ride.participants.filter((p) => p.status === ParticipantStatus.CONFIRMED);
        return points.map((pt, i) => ({
          ...pt,
          seatsOnward: i < points.length - 1 ? seatsFree(ride.totalSeats, points, confirmed, i, i + 1) : null,
        }));
      })(),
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

    if (!req.user!.avatarUrl) {
      return res.status(403).json({ error: 'Add a profile photo before requesting a seat' });
    }

    const validation = claimSeatSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const { seatsRequested } = validation.data;
    const pickupStopId = validation.data.pickupStopId ?? null;
    const dropoffStopId = validation.data.dropoffStopId ?? null;
    const rideId = req.params.id;
    const passengerId = req.user!.id;

    // Get ride and check availability
    const ride = await prisma.ride.findUnique({
      where: { id: rideId },
      include: {
        participants: {
          where: {
            OR: [{ passengerId }, { status: ParticipantStatus.CONFIRMED }],
          },
          select: { ...segmentFields, passengerId: true },
        },
        stops: { select: stopSelect },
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

    if (ride.participants.some((p) => p.passengerId === passengerId)) {
      return res.status(400).json({ error: 'You have already requested this ride' });
    }

    const points = routePoints(ride, ride.stops);
    const [from, to] = participantRange(points, { pickupStopId, dropoffStopId });
    if ((pickupStopId && points[from].stopId !== pickupStopId) || (dropoffStopId && points[to].stopId !== dropoffStopId)) {
      return res.status(400).json({ error: 'That stop isn’t on this ride' });
    }
    if (from >= to) {
      return res.status(400).json({ error: 'Pick a drop-off that comes after your pickup' });
    }

    if (seatsFree(ride.totalSeats, points, ride.participants, from, to) < seatsRequested) {
      return res.status(400).json({ error: 'Not enough seats available' });
    }

    // Create participation request
    const participant = await prisma.rideParticipant.create({
      data: {
        rideId,
        passengerId,
        seatsRequested,
        pickupStopId,
        dropoffStopId,
        quotedPrice: segmentPrice(ride, points, from, to),
        status: ParticipantStatus.PENDING,
      },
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
    });

    const seats = seatsRequested === 1 ? 'a seat' : `${seatsRequested} seats`;
    await notify(prisma, passengerId, [{
      userId: ride.driverId,
      type: 'SEAT_REQUESTED',
      message: `${req.user!.name} requested ${seats} on your ride ${rideLabel(ride)}`,
      link: `/rides/${ride.id}`,
    }]);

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
      include: {
        participants: { where: { status: ParticipantStatus.CONFIRMED }, select: segmentFields },
        stops: { select: stopSelect },
      },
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

    // If confirming, check seats on the passenger's stretch and update the
    // seats open for the whole trip
    if (status === 'CONFIRMED') {
      const problem = await prisma.$transaction(async (tx) => {
        // Lock the ride so two confirmations can't both take the last seat
        await tx.$queryRaw`SELECT "id" FROM "Ride" WHERE "id" = ${rideId} FOR UPDATE`;
        const fresh = await tx.ride.findUniqueOrThrow({
          where: { id: rideId },
          include: {
            participants: { where: { status: ParticipantStatus.CONFIRMED }, select: segmentFields },
            stops: { select: stopSelect },
          },
        });
        if (fresh.status !== RideStatus.ACTIVE) return 'Ride is no longer active';
        const points = routePoints(fresh, fresh.stops);
        const [from, to] = participantRange(points, claim);
        if (seatsFree(fresh.totalSeats, points, fresh.participants, from, to) < claim.seatsRequested) {
          return 'Not enough seats available';
        }
        const confirmed = await tx.rideParticipant.updateMany({
          where: { id: claimId, status: ParticipantStatus.PENDING },
          data: { status: ParticipantStatus.CONFIRMED },
        });
        if (confirmed.count === 0) return 'Claim has already been processed';
        await tx.ride.update({
          where: { id: rideId },
          data: { availableSeats: seatsFree(fresh.totalSeats, points, [...fresh.participants, claim]) },
        });
        return null;
      });
      if (problem) {
        return res.status(400).json({ error: problem });
      }
    } else {
      await prisma.rideParticipant.update({
        where: { id: claimId },
        data: { status: ParticipantStatus.REJECTED },
      });
    }

    await notify(prisma, req.user!.id, [{
      userId: claim.passengerId,
      type: status === 'CONFIRMED' ? 'SEAT_APPROVED' : 'SEAT_DECLINED',
      message: status === 'CONFIRMED'
        ? `${req.user!.name} approved your seat on ${rideLabel(ride)}`
        : `${req.user!.name} declined your seat request on ${rideLabel(ride)}`,
      link: `/rides/${ride.id}`,
    }]);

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
    let requestReopened = false;
    if (claim.status === ParticipantStatus.CONFIRMED) {
      requestReopened = await prisma.$transaction(async (tx) => {
        // Lock the ride so the seat count isn't computed from a stale passenger list
        await tx.$queryRaw`SELECT "id" FROM "Ride" WHERE "id" = ${rideId} FOR UPDATE`;
        const ride = await tx.ride.findUniqueOrThrow({
          where: { id: rideId },
          include: {
            participants: {
              where: { status: ParticipantStatus.CONFIRMED, id: { not: claim.id } },
              select: segmentFields,
            },
            stops: { select: stopSelect },
          },
        });
        await tx.rideParticipant.delete({
          where: { id: claim.id },
        });
        await tx.ride.update({
          where: { id: rideId },
          data: { availableSeats: seatsFree(ride.totalSeats, routePoints(ride, ride.stops), ride.participants) },
        });
        // A seat that came from accepting an offer on a ride request puts
        // that request back on the board
        const reopened = await tx.rideRequest.updateMany({
          where: { fulfilledByRideId: rideId, requesterId: passengerId, status: RequestStatus.FULFILLED },
          data: { status: RequestStatus.OPEN, fulfilledByRideId: null },
        });
        if (reopened.count > 0) {
          await tx.rideOffer.updateMany({
            where: { rideId, driverId: ride.driverId, status: OfferStatus.ACCEPTED, request: { requesterId: passengerId } },
            data: { status: OfferStatus.WITHDRAWN },
          });
        }
        return reopened.count > 0;
      });
    } else {
      // Just delete the pending/rejected claim
      await prisma.rideParticipant.delete({
        where: { id: claim.id },
      });
    }

    // A rejected claim is already off the driver's plate
    if (claim.status !== ParticipantStatus.REJECTED) {
      const ride = await prisma.ride.findUnique({ where: { id: rideId } });
      if (ride) {
        await notify(prisma, passengerId, [{
          userId: ride.driverId,
          type: 'SEAT_CANCELLED',
          message: claim.status === ParticipantStatus.CONFIRMED
            ? `${req.user!.name} cancelled their seat on ${rideLabel(ride)}`
            : `${req.user!.name} withdrew their seat request on ${rideLabel(ride)}`,
          link: `/rides/${ride.id}`,
        }]);
      }
    }

    res.json({
      message: requestReopened
        ? 'Seat cancelled. Your ride request is back on the board.'
        : 'Claim cancelled successfully',
      requestReopened,
    });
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

    const isDriver = ride.driverId === req.user!.id;
    if (!isDriver && !req.user!.isAdmin) {
      return res.status(403).json({ error: 'Only the driver can cancel this ride' });
    }
    const moderation = isDriver ? null : removalReason(req.body);
    if (moderation && 'error' in moderation) return res.status(400).json({ error: moderation.error });

    if (ride.status === RideStatus.CANCELLED) {
      return res.status(400).json({ error: 'Ride is already cancelled' });
    }

    // Everyone with a stake in the ride hears about it
    const [participants, linkedRequests, openOffers] = await Promise.all([
      prisma.rideParticipant.findMany({
        where: { rideId: ride.id, status: { in: [ParticipantStatus.PENDING, ParticipantStatus.CONFIRMED] } },
        select: { passengerId: true },
      }),
      prisma.rideRequest.findMany({
        where: { fulfilledByRideId: ride.id, status: RequestStatus.FULFILLED },
        select: { requesterId: true },
      }),
      prisma.rideOffer.findMany({
        where: { rideId: ride.id, status: OfferStatus.PENDING },
        select: { request: { select: { requesterId: true } } },
      }),
    ]);

    // Requests this ride was offered to go back on the board
    await prisma.$transaction([
      prisma.ride.update({
        where: { id: req.params.id },
        data: { status: RideStatus.CANCELLED },
      }),
      prisma.rideRequest.updateMany({
        where: { fulfilledByRideId: req.params.id, status: RequestStatus.FULFILLED },
        data: { status: RequestStatus.OPEN, fulfilledByRideId: null },
      }),
      prisma.rideOffer.updateMany({
        where: { rideId: req.params.id, status: { in: [OfferStatus.PENDING, OfferStatus.ACCEPTED] } },
        data: { status: OfferStatus.WITHDRAWN },
      }),
    ]);

    // notify() keeps one per person, so the most specific message comes first
    const label = rideLabel(ride);
    await notify(prisma, req.user!.id, [
      ...linkedRequests.map((r) => ({
        userId: r.requesterId,
        type: 'RIDE_CANCELLED' as const,
        message: `The ride ${label} was cancelled. Your request is back on the board.`,
        link: '/my-rides?tab=requests',
      })),
      ...participants.map((p) => ({
        userId: p.passengerId,
        type: 'RIDE_CANCELLED' as const,
        message: `The ride ${label} was cancelled`,
        link: '/my-rides?tab=riding',
      })),
      ...openOffers.map((o) => ({
        userId: o.request.requesterId,
        type: 'RIDE_CANCELLED' as const,
        message: `The ride ${label} was cancelled, so its offer to you is off the table`,
        link: '/my-rides?tab=requests',
      })),
    ]);
    if (moderation) {
      await afterModeratorRemoval(prisma, req.user!.id, {
        ownerId: ride.driverId, what: `ride ${label}`, reason: moderation.reason,
        link: '/my-rides?tab=driving', target: { reportedRideId: ride.id },
      });
    }

    res.json({ message: 'Ride cancelled' });
  } catch (error) {
    console.error('Cancel ride error:', error);
    res.status(500).json({ error: 'Failed to cancel ride' });
  }
});

export default router;
