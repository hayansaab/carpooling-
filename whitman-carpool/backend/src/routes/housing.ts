import express, { Router, Response } from 'express';
import { z } from 'zod';
import { put, del } from '@vercel/blob';
import { Prisma, PrismaClient, HousingStatus, HousingType, InquiryStatus } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import {
  sendHousingInquiryEmail,
  sendInquiryAcceptedEmail,
  sendInquiryDeclinedEmail,
  InquiryDeclineReason,
} from '../services/email.js';
import { IMAGE_TYPES, imageTypeOf } from '../services/images.js';
import { consume, tooMany, LIMITS } from '../services/rateLimit.js';
import { checkUploadedUrl } from '../services/blob.js';
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  contactSelect,
  hidePrivate,
  isExpired,
  isHousingPhotoUrl,
  isUploadedBy,
  milesToCampus,
  ownerSelect,
  startOfToday,
} from '../services/housing.js';
import { notify } from '../services/notifications.js';
import { TOO_FAR_AHEAD, withinPostingWindow } from '../services/validation.js';
import { afterModeratorRemoval, removalReason } from '../services/moderation.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schemas
const dateString = z
  .string()
  .refine((s) => !isNaN(Date.parse(s)), 'Invalid date')
  .transform((s) => new Date(s));
const listingDate = dateString.refine(withinPostingWindow, TOO_FAR_AHEAD);

const listingFields = z.object({
  type: z.nativeEnum(HousingType),
  title: z.string().trim().min(5).max(100),
  description: z.string().trim().min(20).max(3000),
  rentMonthly: z.number().int().min(0).max(10000),
  utilitiesIncluded: z.boolean().default(false),
  address: z.string().trim().max(200).nullish(),
  neighborhood: z.string().trim().max(100).nullish(),
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
  availableFrom: listingDate,
  availableTo: listingDate.nullish(),
  bedrooms: z.number().int().min(0).max(20).nullish(),
  bathrooms: z.number().min(0).max(10).multipleOf(0.5).nullish(),
  roomsAvailable: z.number().int().min(1).max(20).default(1),
  furnished: z.boolean().default(false),
  petsAllowed: z.boolean().default(false),
  photoUrls: z
    .array(z.string().url().refine(isHousingPhotoUrl, 'Upload photos through the app'))
    .max(MAX_PHOTOS, `Up to ${MAX_PHOTOS} photos`)
    .default([]),
});

type ListingInput = Partial<z.infer<typeof listingFields>>;

// Checks that span fields. Edits run these against the merged listing.
function listingIssues(l: ListingInput): { path: string[]; message: string }[] {
  const issues: { path: string[]; message: string }[] = [];
  if (l.availableTo && l.availableFrom && l.availableTo <= l.availableFrom) {
    issues.push({ path: ['availableTo'], message: 'Move-out must be after move-in' });
  }
  if (l.availableTo && l.availableTo < startOfToday()) {
    issues.push({ path: ['availableTo'], message: 'Move-out can’t be in the past' });
  }
  if ((l.lat == null) !== (l.lng == null)) {
    issues.push({ path: ['lat'], message: 'Location needs both coordinates' });
  }
  if (l.type === HousingType.SUBLET && !l.availableTo) {
    issues.push({ path: ['availableTo'], message: 'Sublets need an end date' });
  }
  return issues;
}

const createListingSchema = listingFields.superRefine((l, ctx) => {
  listingIssues(l).forEach((issue) => ctx.addIssue({ code: 'custom', ...issue }));
});

// CANCELLED and REMOVED only come from DELETE.
const updateListingSchema = listingFields
  .partial()
  .extend({ status: z.enum([HousingStatus.ACTIVE, HousingStatus.FILLED]).optional() });

const inquirySchema = z.object({
  message: z.string().trim().min(10).max(1000),
});

const updateInquirySchema = z.object({
  status: z.enum([InquiryStatus.ACCEPTED, InquiryStatus.DECLINED]),
});

const listQuerySchema = z.object({
  // "places" is rooms and sublets on offer; "wanted" is people looking.
  view: z.enum(['places', 'wanted']).default('places'),
  type: z.enum([HousingType.ROOM, HousingType.SUBLET]).optional(),
  q: z.string().trim().max(100).optional(),
  maxRent: z.coerce.number().int().min(0).optional(),
  moveIn: dateString.optional(),
  moveOut: dateString.optional(),
  furnished: z.literal('true').optional(),
  petsAllowed: z.literal('true').optional(),
  sort: z.enum(['newest', 'rent', 'distance', 'moveIn']).default('newest'),
});

function validationError(res: Response, error: z.ZodError) {
  return res.status(400).json({ error: 'Validation failed', details: error.errors });
}

// Housing is higher-stakes than a ride, so the profile photo the app asks for
// is enforced here as well as in the frontend.
async function hasProfilePhoto(prisma: PrismaClient, userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true } });
  return !!user?.avatarUrl;
}

// Who to tell about an inquiry, honouring the email setting.
const notifySelect = { id: true, email: true, emailNotifications: true };

const pendingInquiriesOf = (prisma: PrismaClient | Prisma.TransactionClient, listingId: string) =>
  prisma.housingInquiry.findMany({
    where: { listingId, status: InquiryStatus.PENDING },
    select: { inquirer: { select: notifySelect } },
  });

// Awaited so the function isn't frozen mid-send, but a failed notification
// never fails the request.
async function notifyDeclined(
  prisma: PrismaClient,
  actorId: string,
  inquiries: { inquirer: { id: string; email: string; emailNotifications: boolean } }[],
  p: { ownerName: string; listingTitle: string; listingId: string; reason: InquiryDeclineReason }
) {
  const title = `"${p.listingTitle}"`;
  await notify(
    prisma,
    actorId,
    inquiries.map((i) => ({
      userId: i.inquirer.id,
      type: 'INQUIRY_CLOSED' as const,
      message:
        p.reason === 'declined'
          ? `${p.ownerName} declined your inquiry about ${title}`
          : p.reason === 'filled'
            ? `${title} has been filled, so your inquiry was closed`
            : `${title} was taken down, so your inquiry was closed`,
      link: p.reason === 'removed' ? '/housing' : `/housing/${p.listingId}`,
    })),
    { email: false }
  );
  await Promise.all(
    inquiries
      .filter((i) => i.inquirer.emailNotifications)
      .map((i) =>
        sendInquiryDeclinedEmail(i.inquirer.email, p).catch((emailError) =>
          console.error('Inquiry declined email error:', emailError)
        )
      )
  );
}

function deletePhotos(urls: string[]) {
  return Promise.all(urls.map((url) => del(url).catch((e) => console.error('Delete listing photo error:', e))));
}

// GET /housing - Browse active listings
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = listQuerySchema.safeParse(req.query);
    if (!validation.success) return validationError(res, validation.error);
    const f = validation.data;

    const and: Prisma.HousingListingWhereInput[] = [
      { status: HousingStatus.ACTIVE },
      { owner: { disabledAt: null } },
      { OR: [{ availableTo: null }, { availableTo: { gte: startOfToday() } }] },
    ];
    if (f.view === 'wanted') {
      and.push({ type: HousingType.ROOMMATE_WANTED });
    } else {
      and.push({ type: f.type ?? { in: [HousingType.ROOM, HousingType.SUBLET] } });
    }
    if (f.q) {
      and.push({
        OR: [
          { title: { contains: f.q, mode: 'insensitive' } },
          { description: { contains: f.q, mode: 'insensitive' } },
          { neighborhood: { contains: f.q, mode: 'insensitive' } },
        ],
      });
    }
    if (f.maxRent != null) and.push({ rentMonthly: { lte: f.maxRent } });
    if (f.moveIn) and.push({ availableFrom: { lte: f.moveIn } });
    if (f.moveOut) and.push({ OR: [{ availableTo: null }, { availableTo: { gte: f.moveOut } }] });
    if (f.furnished) and.push({ furnished: true });
    if (f.petsAllowed) and.push({ petsAllowed: true });

    const orderBy: Prisma.HousingListingOrderByWithRelationInput =
      f.sort === 'rent'
        ? { rentMonthly: 'asc' }
        : f.sort === 'distance'
          ? { distanceMiles: { sort: 'asc', nulls: 'last' } }
          : f.sort === 'moveIn'
            ? { availableFrom: 'asc' }
            : { createdAt: 'desc' };

    const listings = await prisma.housingListing.findMany({
      where: { AND: and },
      include: { owner: { select: ownerSelect } },
      orderBy,
      take: 100,
    });

    res.json({
      listings: listings.map((l) => hidePrivate(l, l.ownerId === req.user!.id)),
    });
  } catch (error) {
    console.error('List housing error:', error);
    res.status(500).json({ error: 'Failed to list housing' });
  }
});

// POST /housing - Post a listing
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = createListingSchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);
    const data = validation.data;
    if (!data.photoUrls.every((url) => isUploadedBy(url, req.user!.id))) {
      return res.status(400).json({ error: 'Upload photos through the app' });
    }

    if (!(await hasProfilePhoto(prisma, req.user!.id))) {
      return res.status(403).json({ error: 'Add a profile photo before posting housing' });
    }

    const listing = await prisma.housingListing.create({
      data: {
        ...data,
        ownerId: req.user!.id,
        distanceMiles: data.lat != null && data.lng != null ? milesToCampus(data.lat, data.lng) : null,
      },
      include: { owner: { select: ownerSelect } },
    });

    res.status(201).json({ listing });
  } catch (error) {
    console.error('Create listing error:', error);
    res.status(500).json({ error: 'Failed to create listing' });
  }
});

// PUT /housing/photos - Upload one listing photo. The URL then goes into the
// listing's photoUrls when it's posted or saved.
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
      const blob = await put(`housing/${req.user!.id}.${type.ext}`, req.body, {
        access: 'public',
        addRandomSuffix: true,
        contentType: req.headers['content-type'],
        cacheControlMaxAge: 60 * 60 * 24 * 365,
      });

      checkUploadedUrl(blob.url, '/housing/');
      res.status(201).json({ url: blob.url });
    } catch (error) {
      console.error('Upload listing photo error:', error);
      res.status(500).json({ error: 'Failed to upload photo' });
    }
  }
);

// GET /housing/mine - The user's own listings and the inquiries they've sent
router.get('/mine', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;

    const [listings, inquiries] = await Promise.all([
      prisma.housingListing.findMany({
        where: { ownerId: userId, status: { not: HousingStatus.CANCELLED } },
        include: {
          owner: { select: ownerSelect },
          inquiries: {
            include: { inquirer: { select: contactSelect } },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.housingInquiry.findMany({
        where: { inquirerId: userId },
        include: { listing: { include: { owner: { select: contactSelect } } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    res.json({
      listings: listings.map((l) => ({ ...l, expired: isExpired(l) })),
      inquiries: inquiries.map((inquiry) => {
        const { listing } = inquiry;
        const accepted = inquiry.status === InquiryStatus.ACCEPTED && listing.status !== HousingStatus.REMOVED;
        return {
          ...inquiry,
          listing: {
            ...hidePrivate(listing, accepted),
            expired: isExpired(listing),
            owner: { ...listing.owner, phone: accepted ? listing.owner.phone : null, email: accepted ? listing.owner.email : null },
          },
        };
      }),
    });
  } catch (error) {
    console.error('Get my housing error:', error);
    res.status(500).json({ error: 'Failed to get your housing' });
  }
});

// GET /housing/:id - Listing details
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const listing = await prisma.housingListing.findUnique({
      where: { id: req.params.id },
      include: {
        owner: { select: contactSelect },
        inquiries: {
          include: { inquirer: { select: contactSelect } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    const isOwner = listing?.ownerId === req.user!.id;
    if (!listing || (listing.status === HousingStatus.REMOVED && !isOwner && !req.user!.isAdmin)) {
      return res.status(404).json({ error: 'Listing not found' });
    }

    const userInquiry = listing.inquiries.find((i) => i.inquirerId === req.user!.id);
    const isAccepted = userInquiry?.status === InquiryStatus.ACCEPTED && listing.status !== HousingStatus.REMOVED;

    // Like a driver's phone on a ride, the owner's contact details and the
    // exact address are shared only once the owner accepts.
    const canSeeContact = isOwner || isAccepted;
    const { inquiries, ...rest } = listing;

    res.json({
      listing: {
        ...hidePrivate(rest, canSeeContact),
        owner: {
          ...listing.owner,
          phone: canSeeContact ? listing.owner.phone : null,
          email: canSeeContact ? listing.owner.email : null,
        },
        expired: isExpired(listing),
        isOwner,
        userInquiry: userInquiry
          ? { id: userInquiry.id, status: userInquiry.status, message: userInquiry.message, createdAt: userInquiry.createdAt }
          : null,
        // The inquiry form tells people their phone and email go to the owner.
        inquiries: isOwner ? inquiries : [],
      },
    });
  } catch (error) {
    console.error('Get listing error:', error);
    res.status(500).json({ error: 'Failed to get listing' });
  }
});

// PATCH /housing/:id - Edit a listing, mark it filled, or reopen it (owner only)
router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = updateListingSchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);
    const data = validation.data;

    const listing = await prisma.housingListing.findUnique({ where: { id: req.params.id } });
    if (!listing) {
      return res.status(404).json({ error: 'Listing not found' });
    }
    if (listing.ownerId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the lister can edit this listing' });
    }
    if (listing.status === HousingStatus.CANCELLED || listing.status === HousingStatus.REMOVED) {
      return res.status(400).json({ error: 'This listing has been taken down' });
    }
    if (data.photoUrls && !data.photoUrls.every((url) => listing.photoUrls.includes(url) || isUploadedBy(url, listing.ownerId))) {
      return res.status(400).json({ error: 'Upload photos through the app' });
    }

    // Only check dates and location the edit touches, so a plain "mark as
    // filled" on a listing that has since expired still works.
    const merged = { ...listing, ...data };
    const touched = new Set(Object.keys(data));
    const issues = listingIssues(merged).filter((issue) =>
      issue.path[0] === 'lat'
        ? touched.has('lat') || touched.has('lng')
        : touched.has('availableFrom') || touched.has('availableTo') || touched.has('type')
    );
    if (issues.length > 0) {
      return res.status(400).json({ error: 'Validation failed', details: issues });
    }

    const update: Prisma.HousingListingUpdateInput = { ...data };
    if (touched.has('lat') || touched.has('lng')) {
      update.distanceMiles = merged.lat != null && merged.lng != null ? milesToCampus(merged.lat, merged.lng) : null;
    }

    let closed: Awaited<ReturnType<typeof pendingInquiriesOf>> = [];
    const updated = await prisma.$transaction(async (tx) => {
      // Filling a listing closes out everyone still waiting.
      if (data.status === HousingStatus.FILLED && listing.status !== HousingStatus.FILLED) {
        closed = await pendingInquiriesOf(tx, listing.id);
        await tx.housingInquiry.updateMany({
          where: { listingId: listing.id, status: InquiryStatus.PENDING },
          data: { status: InquiryStatus.DECLINED },
        });
      }
      return tx.housingListing.update({
        where: { id: listing.id },
        data: update,
        include: { owner: { select: ownerSelect } },
      });
    });

    if (data.photoUrls) {
      await deletePhotos(listing.photoUrls.filter((url) => !data.photoUrls!.includes(url)));
    }

    await notifyDeclined(prisma, req.user!.id, closed, { ownerName: req.user!.name, listingTitle: listing.title, listingId: listing.id, reason: 'filled' });

    res.json({ listing: updated });
  } catch (error) {
    console.error('Update listing error:', error);
    res.status(500).json({ error: 'Failed to update listing' });
  }
});

// DELETE /housing/:id - Take a listing down (owner, or an admin)
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const listing = await prisma.housingListing.findUnique({ where: { id: req.params.id } });
    if (!listing) {
      return res.status(404).json({ error: 'Listing not found' });
    }

    const isOwner = listing.ownerId === req.user!.id;
    if (!isOwner && !req.user!.isAdmin) {
      return res.status(403).json({ error: 'Only the lister can remove this listing' });
    }
    const moderation = isOwner ? null : removalReason(req.body);
    if (moderation && 'error' in moderation) return res.status(400).json({ error: moderation.error });

    // An admin removal also hides the address and contact details from
    // people the owner had accepted.
    const closed = await pendingInquiriesOf(prisma, listing.id);
    await prisma.$transaction([
      prisma.housingInquiry.updateMany({
        where: { listingId: listing.id, status: InquiryStatus.PENDING },
        data: { status: InquiryStatus.DECLINED },
      }),
      prisma.housingListing.update({
        where: { id: listing.id },
        data: { status: isOwner ? HousingStatus.CANCELLED : HousingStatus.REMOVED },
      }),
    ]);

    await notifyDeclined(prisma, req.user!.id, closed, { ownerName: req.user!.name, listingTitle: listing.title, listingId: listing.id, reason: 'removed' });
    if (moderation) {
      await afterModeratorRemoval(prisma, req.user!.id, {
        ownerId: listing.ownerId, what: `housing listing "${listing.title}"`, reason: moderation.reason,
        link: `/housing/${listing.id}`, target: { reportedListingId: listing.id },
      });
    }

    res.json({ message: 'Listing removed' });
  } catch (error) {
    console.error('Remove listing error:', error);
    res.status(500).json({ error: 'Failed to remove listing' });
  }
});

// POST /housing/:id/inquiries - Ask about a listing
router.post('/:id/inquiries', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const hit = await consume(prisma, `contact:${req.user!.id}`, LIMITS.contact);
    if (!hit.allowed) return tooMany(res, hit.retryAfterSec, 'You’ve sent a lot of messages. Try again later.');

    const validation = inquirySchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);

    const inquirerId = req.user!.id;
    const listing = await prisma.housingListing.findUnique({
      where: { id: req.params.id },
      include: { owner: { select: notifySelect } },
    });

    if (!listing || listing.status === HousingStatus.REMOVED) {
      return res.status(404).json({ error: 'Listing not found' });
    }
    if (listing.status !== HousingStatus.ACTIVE || isExpired(listing)) {
      return res.status(400).json({ error: 'Listing is no longer active' });
    }
    if (listing.ownerId === inquirerId) {
      return res.status(400).json({ error: 'Cannot inquire about your own listing' });
    }
    if (!(await hasProfilePhoto(prisma, inquirerId))) {
      return res.status(403).json({ error: 'Add a profile photo before reaching out' });
    }

    let inquiry;
    try {
      inquiry = await prisma.housingInquiry.create({
        data: { listingId: listing.id, inquirerId, message: validation.data.message },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return res.status(400).json({ error: 'You have already asked about this listing' });
      }
      throw error;
    }

    await notify(prisma, inquirerId, [{
      userId: listing.ownerId,
      type: 'INQUIRY_RECEIVED',
      message: `${req.user!.name} asked about your listing "${listing.title}"`,
      link: `/housing/${listing.id}`,
    }], { email: false });

    // Awaited so the function isn't frozen mid-send, but a failed email never
    // fails the inquiry.
    if (listing.owner.emailNotifications) {
      try {
        await sendHousingInquiryEmail(listing.owner.email, {
          inquirerName: req.user!.name,
          listingTitle: listing.title,
          message: inquiry.message,
          listingId: listing.id,
        });
      } catch (emailError) {
        console.error('Inquiry email error:', emailError);
      }
    }

    res.status(201).json({ message: 'Inquiry sent', inquiry });
  } catch (error) {
    console.error('Create inquiry error:', error);
    res.status(500).json({ error: 'Failed to send inquiry' });
  }
});

// PATCH /housing/:id/inquiries/:inquiryId - Accept or decline an inquiry
router.patch('/:id/inquiries/:inquiryId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = updateInquirySchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);
    const { status } = validation.data;
    const { id: listingId, inquiryId } = req.params;

    const listing = await prisma.housingListing.findUnique({ where: { id: listingId } });
    if (!listing) {
      return res.status(404).json({ error: 'Listing not found' });
    }
    if (listing.ownerId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the lister can manage inquiries' });
    }
    if (status === InquiryStatus.ACCEPTED && (listing.status !== HousingStatus.ACTIVE || isExpired(listing))) {
      return res.status(400).json({ error: 'Listing is no longer active' });
    }

    const inquiry = await prisma.housingInquiry.findUnique({
      where: { id: inquiryId },
      include: { inquirer: { select: notifySelect } },
    });
    if (!inquiry || inquiry.listingId !== listingId) {
      return res.status(404).json({ error: 'Inquiry not found' });
    }
    if (inquiry.status !== InquiryStatus.PENDING) {
      return res.status(400).json({ error: 'Inquiry has already been answered' });
    }

    // Accepting shares contact details and the address; it doesn't fill the
    // listing, since there may be more than one room.
    await prisma.housingInquiry.update({ where: { id: inquiryId }, data: { status } });

    if (status === InquiryStatus.ACCEPTED) {
      await notify(prisma, req.user!.id, [{
        userId: inquiry.inquirerId,
        type: 'INQUIRY_ACCEPTED',
        message: `${req.user!.name} accepted your inquiry about "${listing.title}"`,
        link: `/housing/${listingId}`,
      }], { email: false });
      if (inquiry.inquirer.emailNotifications) {
        try {
          await sendInquiryAcceptedEmail(inquiry.inquirer.email, {
            ownerName: req.user!.name,
            listingTitle: listing.title,
            listingId,
          });
        } catch (emailError) {
          console.error('Inquiry accepted email error:', emailError);
        }
      }
    } else {
      await notifyDeclined(prisma, req.user!.id, [inquiry], { ownerName: req.user!.name, listingTitle: listing.title, listingId, reason: 'declined' });
    }

    res.json({ message: status === InquiryStatus.ACCEPTED ? 'Inquiry accepted' : 'Inquiry declined' });
  } catch (error) {
    console.error('Update inquiry error:', error);
    res.status(500).json({ error: 'Failed to update inquiry' });
  }
});

// DELETE /housing/:id/inquiries - Withdraw your own inquiry
router.delete('/:id/inquiries', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const inquiry = await prisma.housingInquiry.findFirst({
      where: { listingId: req.params.id, inquirerId: req.user!.id },
    });

    if (!inquiry) {
      return res.status(404).json({ error: 'Inquiry not found' });
    }
    // A decline is final, so someone can't keep re-asking.
    if (inquiry.status === InquiryStatus.DECLINED) {
      return res.status(400).json({ error: 'This inquiry was already declined' });
    }

    await prisma.housingInquiry.delete({ where: { id: inquiry.id } });

    res.json({ message: 'Inquiry withdrawn' });
  } catch (error) {
    console.error('Withdraw inquiry error:', error);
    res.status(500).json({ error: 'Failed to withdraw inquiry' });
  }
});

export default router;
