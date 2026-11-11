import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import { getFeatures, FEATURE_KEYS } from '../services/features.js';
import { sendMemberInviteEmail } from '../services/email.js';
import { consume, tooMany, LIMITS } from '../services/rateLimit.js';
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
            status: true,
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
        reportedRequest: {
          select: {
            id: true,
            origin: true,
            destination: true,
            preferredDate: true,
            status: true,
            requesterId: true,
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
    
    const query = z.object({
      search: z.string().trim().max(100).default(''),
      page: z.coerce.number().int().min(1).default(1),
    }).safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: 'Invalid search or page' });
    const { search, page } = query.data;
    const where: Prisma.UserWhereInput = search ? { OR: [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ] } : {};
    const [users, total] = await Promise.all([prisma.user.findMany({
      where, skip: (page - 1) * 25, take: 25,
      select: {
        id: true,
        email: true,
        name: true,
        classYear: true,
        isVerified: true,
        avatarUrl: true,
        isAdmin: true,
        externalAccessAllowed: true,
        disabledAt: true,
        disabledReason: true,
        blockedFeatures: true,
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
    }), prisma.user.count({ where })]);

    res.json({ users, total, page, pageSize: 25 });
  } catch (error) {
    console.error('Get users error:', error);
    res.status(500).json({ error: 'Failed to get users' });
  }
});


// Admin-created members still prove email ownership and choose their own password.
router.post('/users', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const parsed = z.object({
      name: z.string().trim().min(2).max(100),
      email: z.string().trim().toLowerCase().email().max(254),
    }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid name and email address' });
    const budget = await consume(prisma, `admin-invite:${req.user!.id}`, LIMITS.sendCode);
    if (!budget.allowed) return tooMany(res, budget.retryAfterSec);
    const { email, name } = parsed.data;
    if (await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } })) {
      return res.status(409).json({ error: 'A member with this email already exists' });
    }
    const user = await prisma.user.create({
      data: { name, email, passwordHash: await bcrypt.hash(randomBytes(32).toString('hex'), 12),
        externalAccessAllowed: !email.endsWith('@whitman.edu') },
      select: { id: true, name: true, email: true },
    });
    let invitationSent = true;
    try { await sendMemberInviteEmail(email); } catch { invitationSent = false; }
    res.status(201).json({ user, invitationSent });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(409).json({ error: 'A member with this email already exists' });
    }
    console.error('Add member error:', error);
    res.status(500).json({ error: 'Could not add member' });
  }
});

router.post('/users/:id/invite', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const user = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!user) return res.status(404).json({ error: 'Member not found' });
    if (user.disabledAt || user.isVerified) return res.status(400).json({ error: 'Only pending, enabled members can be invited' });
    const budget = await consume(prisma, `admin-invite:${req.user!.id}`, LIMITS.sendCode);
    if (!budget.allowed) return tooMany(res, budget.retryAfterSec);
    await sendMemberInviteEmail(user.email);
    res.json({ message: 'Invitation sent' });
  } catch (error) {
    res.status(502).json({ error: 'Could not send invitation. Try again later.' });
  }
});

// PATCH /admin/users/access - Open or close sections for one or more members.
// Sections in neither list are left as they are, so the same call serves one
// member ("only housing": allow housing, block the rest) and bulk changes.
// Admins always keep full access and are skipped.
const featureList = z.array(z.enum(FEATURE_KEYS)).max(FEATURE_KEYS.length).default([]);
const accessSchema = z.object({
  userIds: z.array(z.string().uuid()).min(1, 'Choose at least one member').max(500, 'Choose at most 500 members at a time'),
  allow: featureList,
  block: featureList,
}).strict().refine((d) => d.allow.length + d.block.length > 0, { message: 'Choose at least one section to change' })
  .refine((d) => !d.allow.some((key) => d.block.includes(key)), { message: 'A section can’t be both allowed and blocked' });

router.patch('/users/access', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const parsed = accessSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.errors[0]?.message ?? 'Invalid access change' });
    const { allow, block } = parsed.data;
    const userIds = [...new Set(parsed.data.userIds)];

    const members = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, isAdmin: true, blockedFeatures: true },
    });
    const editable = members.filter((m) => !m.isAdmin);
    const changes = editable
      .map((m) => {
        const next = FEATURE_KEYS.filter((key) => block.includes(key) || (m.blockedFeatures.includes(key) && !allow.includes(key)));
        const same = next.length === m.blockedFeatures.length && next.every((key) => m.blockedFeatures.includes(key));
        return same ? null : prisma.user.update({ where: { id: m.id }, data: { blockedFeatures: next } });
      })
      .filter((u): u is NonNullable<typeof u> => u !== null);
    if (changes.length) await prisma.$transaction(changes);

    res.json({
      updated: changes.length,
      unchanged: editable.length - changes.length,
      skippedAdmins: members.length - editable.length,
      notFound: userIds.length - members.length,
    });
  } catch (error) {
    console.error('Update member access error:', error);
    res.status(500).json({ error: 'Could not update member access' });
  }
});

router.patch('/users/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const parsed = z.object({ disabled: z.boolean(), reason: z.string().trim().max(500).optional() }).strict().safeParse(req.body);
    if (!parsed.success || (parsed.data.disabled && !parsed.data.reason)) {
      return res.status(400).json({ error: 'A reason is required when disabling an account' });
    }
    if (req.params.id === req.user!.id) return res.status(400).json({ error: 'You cannot disable your own account' });
    // Keep administrator accounts protected from this member moderation workflow.
    const result = await prisma.user.updateMany({
      where: { id: req.params.id, isAdmin: false },
      data: {
        disabledAt: parsed.data.disabled ? new Date() : null,
        disabledReason: parsed.data.disabled ? parsed.data.reason : null,
        tokenVersion: { increment: 1 },
        verificationCode: null, verificationCodeExpiresAt: null, verificationAttempts: 0,
      },
    });
    if (!result.count) return res.status(400).json({ error: 'Member not found or administrator account is protected' });
    res.json({ message: parsed.data.disabled ? 'Account disabled and sessions revoked' : 'Account enabled' });
  } catch (error) {
    res.status(500).json({ error: 'Could not update member' });
  }
});

router.patch('/settings', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = z.object({ key: z.enum(FEATURE_KEYS), enabled: z.boolean() }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid website setting' });
    const prisma: PrismaClient = req.app.locals.prisma;
    const { key, enabled } = parsed.data;
    await prisma.siteFeature.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });
    res.json({ features: await getFeatures(prisma) });
  } catch (error) {
    res.status(500).json({ error: 'Could not save website setting' });
  }
});

export default router;
