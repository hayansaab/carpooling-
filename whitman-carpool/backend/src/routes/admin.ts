import { Router, Response } from 'express';
import { z } from 'zod';
import { Prisma, PrismaClient, ParticipantStatus, RideStatus, ReportStatus, FeedbackStatus, HousingStatus, MarketItemStatus, LostFoundStatus } from '@prisma/client';
import { authMiddleware, adminMiddleware, AuthenticatedRequest } from '../middleware/auth.js';

const router = Router();

// All routes require authentication and admin access
router.use(authMiddleware);
router.use(adminMiddleware);

// CO2 emission factor: kg CO2 per mile (EPA average)
const CO2_FACTOR = parseFloat(process.env.CO2_FACTOR_KG_PER_MILE || '0.404');

// GET /admin/stats - Get platform statistics and sustainability metrics
router.get('/stats', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    // Basic counts
    const [
      totalUsers,
      totalRides,
      activeRides,
      totalRequests,
      totalListings,
      activeListings,
      totalInquiries,
      totalItems,
      activeItems,
      soldItems,
      totalOffers,
      totalLostFound,
      activeLostFound,
      resolvedLostFound,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.ride.count(),
      prisma.ride.count({ where: { status: RideStatus.ACTIVE } }),
      prisma.rideRequest.count(),
      prisma.housingListing.count(),
      prisma.housingListing.count({ where: { status: HousingStatus.ACTIVE } }),
      prisma.housingInquiry.count(),
      prisma.marketItem.count(),
      prisma.marketItem.count({ where: { status: { in: [MarketItemStatus.ACTIVE, MarketItemStatus.RESERVED] } } }),
      prisma.marketItem.count({ where: { status: MarketItemStatus.SOLD } }),
      prisma.marketOffer.count(),
      prisma.lostFoundPost.count(),
      prisma.lostFoundPost.count({ where: { status: LostFoundStatus.ACTIVE } }),
      prisma.lostFoundPost.count({ where: { status: LostFoundStatus.RESOLVED } }),
    ]);

    // Seat statistics
    const seatStats = await prisma.ride.aggregate({
      _sum: {
        totalSeats: true,
        availableSeats: true,
      },
      where: {
        status: { in: [RideStatus.ACTIVE, RideStatus.COMPLETED] },
      },
    });

    const totalSeatsOffered = seatStats._sum.totalSeats || 0;
    const seatsRemaining = seatStats._sum.availableSeats || 0;
    const seatsFilled = totalSeatsOffered - seatsRemaining;

    // Sustainability metrics - get confirmed participations with ride miles
    const confirmedRides = await prisma.rideParticipant.findMany({
      where: {
        status: ParticipantStatus.CONFIRMED,
      },
      include: {
        ride: {
          select: {
            estimatedMiles: true,
          },
        },
      },
    });

    let totalMilesSaved = 0;
    confirmedRides.forEach((p) => {
      if (p.ride.estimatedMiles) {
        totalMilesSaved += p.ride.estimatedMiles * p.seatsRequested;
      }
    });

    const co2Avoided = totalMilesSaved * CO2_FACTOR;

    // Top destinations
    const topDestinations = await prisma.ride.groupBy({
      by: ['destination'],
      _count: {
        destination: true,
      },
      orderBy: {
        _count: {
          destination: 'desc',
        },
      },
      take: 10,
    });

    // Peak travel dates (group by date)
    const ridesByDate = await prisma.ride.groupBy({
      by: ['departureDate'],
      _count: {
        id: true,
      },
      orderBy: {
        _count: {
          id: 'desc',
        },
      },
      take: 10,
    });

    // Monthly ride trends (last 6 months)
    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const monthlyRides = await prisma.ride.groupBy({
      by: ['createdAt'],
      _count: {
        id: true,
      },
      where: {
        createdAt: { gte: sixMonthsAgo },
      },
    });

    // Aggregate by month
    const monthlyTrends: Record<string, number> = {};
    monthlyRides.forEach((r) => {
      const month = r.createdAt.toISOString().slice(0, 7); // YYYY-MM
      monthlyTrends[month] = (monthlyTrends[month] || 0) + r._count.id;
    });

    // Report statistics
    const pendingReports = await prisma.report.count({
      where: { status: ReportStatus.PENDING },
    });
    const newFeedback = await prisma.feedback.count({
      where: { status: FeedbackStatus.NEW },
    });

    res.json({
      overview: {
        totalUsers,
        totalRides,
        activeRides,
        totalRequests,
        totalListings,
        activeListings,
        totalInquiries,
        totalItems,
        activeItems,
        soldItems,
        totalOffers,
        totalLostFound,
        activeLostFound,
        resolvedLostFound,
        pendingReports,
        newFeedback,
      },
      seats: {
        totalOffered: totalSeatsOffered,
        filled: seatsFilled,
        fillRate: totalSeatsOffered > 0 
          ? Math.round((seatsFilled / totalSeatsOffered) * 100) 
          : 0,
      },
      sustainability: {
        vehicleMilesSaved: Math.round(totalMilesSaved),
        co2AvoidedKg: Math.round(co2Avoided * 10) / 10,
        co2AvoidedLbs: Math.round(co2Avoided * 2.205 * 10) / 10,
        equivalentTreesPlanted: Math.round(co2Avoided / 21.77), // EPA: 1 tree absorbs ~21.77 kg CO2/year
      },
      topDestinations: topDestinations.map((d) => ({
        destination: d.destination,
        count: d._count.destination,
      })),
      peakDates: ridesByDate.map((d) => ({
        date: d.departureDate.toISOString().split('T')[0],
        count: d._count.id,
      })),
      monthlyTrends: Object.entries(monthlyTrends)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, count]) => ({ month, count })),
    });
  } catch (error) {
    console.error('Get admin stats error:', error);
    res.status(500).json({ error: 'Failed to get statistics' });
  }
});

// GET /admin/reports - Get all reports
router.get('/reports', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const { status } = req.query;

    const where: any = {};
    if (status && status !== 'all') {
      const parsed = z.nativeEnum(ReportStatus).safeParse(status);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid status' });
      }
      where.status = parsed.data;
    }

    const reports = await prisma.report.findMany({
      where,
      include: {
        reporter: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        reportedUser: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        reportedRide: {
          select: {
            id: true,
            origin: true,
            destination: true,
            departureDate: true,
          },
        },
        reportedListing: {
          select: {
            id: true,
            title: true,
            type: true,
            status: true,
          },
        },
        reportedItem: {
          select: {
            id: true,
            title: true,
            category: true,
            status: true,
          },
        },
        reportedPost: {
          select: {
            id: true,
            title: true,
            kind: true,
            status: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.json({ reports });
  } catch (error) {
    console.error('Get reports error:', error);
    res.status(500).json({ error: 'Failed to get reports' });
  }
});

// PATCH /admin/reports/:id - Update report status
router.patch('/reports/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const { status } = req.body;

    if (!Object.values(ReportStatus).includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const report = await prisma.report.update({
      where: { id: req.params.id },
      data: { status },
    });

    res.json({ report });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      return res.status(404).json({ error: 'Report not found' });
    }
    console.error('Update report error:', error);
    res.status(500).json({ error: 'Failed to update report' });
  }
});

// GET /admin/feedback - Feedback sent through the duck assistant
router.get('/feedback', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const feedback = await prisma.feedback.findMany({
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });

    res.json({ feedback });
  } catch (error) {
    console.error('Get feedback error:', error);
    res.status(500).json({ error: 'Failed to get feedback' });
  }
});

// PATCH /admin/feedback/:id - Update feedback status
router.patch('/feedback/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const parsed = z.nativeEnum(FeedbackStatus).safeParse(req.body.status);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const feedback = await prisma.feedback.update({
      where: { id: req.params.id },
      data: { status: parsed.data },
    });

    res.json({ feedback });
  } catch (error) {
    console.error('Update feedback error:', error);
    res.status(500).json({ error: 'Failed to update feedback' });
  }
});

// GET /admin/users - List all users (for moderation)
router.get('/users', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        classYear: true,
        isVerified: true,
        avatarUrl: true,
        isAdmin: true,
        createdAt: true,
        _count: {
          select: {
            ridesAsDriver: true,
            rideParticipations: true,
            reportsAgainst: true,
            housingListings: true,
            marketItems: true,
            lostFoundPosts: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    res.json({ users });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ error: 'Failed to get users' });
  }
});

export default router;
