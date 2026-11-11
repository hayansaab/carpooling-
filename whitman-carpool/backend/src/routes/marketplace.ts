import express, { Router, Response } from 'express';
import { z } from 'zod';
import { put, del } from '@vercel/blob';
import { Prisma, PrismaClient, MarketCategory, ItemCondition, MarketItemStatus, InquiryStatus } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import {
  sendMarketOfferEmail,
  sendMarketOfferAcceptedEmail,
  sendMarketOfferDeclinedEmail,
  OfferDeclineReason,
} from '../services/email.js';
import { IMAGE_TYPES, imageTypeOf } from '../services/images.js';
import { consume, tooMany, LIMITS } from '../services/rateLimit.js';
import { checkUploadedUrl } from '../services/blob.js';
import {
  MAX_PHOTOS,
  MAX_PHOTO_BYTES,
  contactSelect,
  isMarketPhotoUrl,
  isUploadedBy,
  isStale,
  sellerSelect,
  staleCutoff,
} from '../services/marketplace.js';
import { notify } from '../services/notifications.js';
import { afterModeratorRemoval, removalReason } from '../services/moderation.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// Validation schemas
const photoUrls = z
  .array(z.string().url().refine(isMarketPhotoUrl, 'Upload photos through the app'))
  .max(MAX_PHOTOS, `Up to ${MAX_PHOTOS} photos`);

const itemFields = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().min(10).max(2000),
  category: z.nativeEnum(MarketCategory),
  condition: z.nativeEnum(ItemCondition),
  price: z.number().int().min(0).max(5000),
  negotiable: z.boolean().default(false),
  courseCode: z.string().trim().max(20).nullish(),
  photoUrls: photoUrls.default([]),
  pickupArea: z.string().trim().max(100).nullish(),
  canDeliver: z.boolean().default(false),
});

const createItemSchema = itemFields;

// CANCELLED and REMOVED only come from DELETE.
const updateItemSchema = itemFields.partial().extend({
  status: z.enum([MarketItemStatus.ACTIVE, MarketItemStatus.RESERVED, MarketItemStatus.SOLD]).optional(),
  renew: z.literal(true).optional(),
});

// A free item can't be haggled over, and a course code only means something
// on a textbook.
function normalize<T extends { price?: number; negotiable?: boolean; category?: MarketCategory; courseCode?: string | null }>(
  data: T,
  merged: { price: number; category: MarketCategory }
): T {
  const out = { ...data };
  if (merged.price === 0) out.negotiable = false;
  if (merged.category !== MarketCategory.TEXTBOOKS) out.courseCode = null;
  return out;
}

const offerSchema = z.object({
  message: z.string().trim().min(5).max(1000),
  offeredPrice: z.number().int().min(0).max(5000).nullish(),
});

const updateOfferSchema = z.object({
  status: z.enum([InquiryStatus.ACCEPTED, InquiryStatus.DECLINED]),
});

const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.nativeEnum(MarketCategory).optional(),
  condition: z.nativeEnum(ItemCondition).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  free: z.literal('true').optional(),
  sort: z.enum(['newest', 'priceLow', 'priceHigh']).default('newest'),
});

function validationError(res: Response, error: z.ZodError) {
  return res.status(400).json({ error: 'Validation failed', details: error.errors });
}

async function hasProfilePhoto(prisma: PrismaClient, userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { avatarUrl: true } });
  return !!user?.avatarUrl;
}

// Items that are up for grabs: listed, not sold, and not gone stale.
function isOpen(item: { status: MarketItemStatus; renewedAt: Date }): boolean {
  return (item.status === MarketItemStatus.ACTIVE || item.status === MarketItemStatus.RESERVED) && !isStale(item);
}

// A buyer's phone and email reach the seller only once the seller accepts
// their offer, as the offer form promises. A removed item hides them too, the
// same way it hides the seller's from accepted buyers.
function hideBuyerContact<O extends { status: InquiryStatus; buyer: { phone: string | null; email: string } }>(
  offers: O[],
  itemStatus: MarketItemStatus
) {
  return offers.map((offer) => {
    const shared = offer.status === InquiryStatus.ACCEPTED && itemStatus !== MarketItemStatus.REMOVED;
    return shared ? offer : { ...offer, buyer: { ...offer.buyer, phone: null, email: null } };
  });
}

// Who to tell about an offer, honouring the email setting.
const notifySelect = { id: true, email: true, emailNotifications: true };

const pendingOffersOf = (prisma: PrismaClient | Prisma.TransactionClient, itemId: string) =>
  prisma.marketOffer.findMany({
    where: { itemId, status: InquiryStatus.PENDING },
    select: { buyer: { select: notifySelect } },
  });

// Awaited so the function isn't frozen mid-send, but a failed notification
// never fails the request.
async function notifyDeclined(
  prisma: PrismaClient,
  actorId: string,
  offers: { buyer: { id: string; email: string; emailNotifications: boolean } }[],
  p: { sellerName: string; itemTitle: string; itemId: string; reason: OfferDeclineReason }
) {
  const title = `"${p.itemTitle}"`;
  await notify(
    prisma,
    actorId,
    offers.map((o) => ({
      userId: o.buyer.id,
      type: 'MARKET_OFFER_CLOSED' as const,
      message:
        p.reason === 'declined'
          ? `${p.sellerName} declined your offer on ${title}`
          : p.reason === 'sold'
            ? `${title} went to someone else, so your offer was closed`
            : `${title} was taken down, so your offer was closed`,
      link: p.reason === 'removed' ? '/marketplace' : `/marketplace/${p.itemId}`,
    })),
    { email: false }
  );
  await Promise.all(
    offers
      .filter((o) => o.buyer.emailNotifications)
      .map((o) =>
        sendMarketOfferDeclinedEmail(o.buyer.email, p).catch((emailError) =>
          console.error('Offer declined email error:', emailError)
        )
      )
  );
}

function deletePhotos(urls: string[]) {
  return Promise.all(urls.map((url) => del(url).catch((e) => console.error('Delete item photo error:', e))));
}

// GET /marketplace - Browse items for sale
router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = listQuerySchema.safeParse(req.query);
    if (!validation.success) return validationError(res, validation.error);
    const f = validation.data;

    const and: Prisma.MarketItemWhereInput[] = [
      { status: { in: [MarketItemStatus.ACTIVE, MarketItemStatus.RESERVED] } },
      { seller: { disabledAt: null } },
      { renewedAt: { gte: staleCutoff() } },
    ];
    if (f.category) and.push({ category: f.category });
    if (f.condition) and.push({ condition: f.condition });
    if (f.free) {
      and.push({ price: 0 });
    } else {
      if (f.minPrice != null) and.push({ price: { gte: f.minPrice } });
      if (f.maxPrice != null) and.push({ price: { lte: f.maxPrice } });
    }
    if (f.q) {
      and.push({
        OR: [
          { title: { contains: f.q, mode: 'insensitive' } },
          { description: { contains: f.q, mode: 'insensitive' } },
          { courseCode: { contains: f.q, mode: 'insensitive' } },
          { pickupArea: { contains: f.q, mode: 'insensitive' } },
        ],
      });
    }

    const orderBy: Prisma.MarketItemOrderByWithRelationInput[] =
      f.sort === 'priceLow'
        ? [{ price: 'asc' }, { createdAt: 'desc' }]
        : f.sort === 'priceHigh'
          ? [{ price: 'desc' }, { createdAt: 'desc' }]
          : [{ createdAt: 'desc' }];

    const items = await prisma.marketItem.findMany({
      where: { AND: and },
      include: { seller: { select: sellerSelect } },
      orderBy,
      take: 120,
    });

    res.json({ items });
  } catch (error) {
    console.error('List items error:', error);
    res.status(500).json({ error: 'Failed to list items' });
  }
});

// POST /marketplace - Post an item
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = createItemSchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);
    const data = normalize(validation.data, validation.data);
    if (!data.photoUrls.every((url) => isUploadedBy(url, req.user!.id))) {
      return res.status(400).json({ error: 'Upload photos through the app' });
    }

    if (!(await hasProfilePhoto(prisma, req.user!.id))) {
      return res.status(403).json({ error: 'Add a profile photo before selling' });
    }

    const item = await prisma.marketItem.create({
      data: { ...data, sellerId: req.user!.id },
      include: { seller: { select: sellerSelect } },
    });

    res.status(201).json({ item });
  } catch (error) {
    console.error('Create item error:', error);
    res.status(500).json({ error: 'Failed to post item' });
  }
});

// PUT /marketplace/photos - Upload one item photo. The URL then goes into the
// item's photoUrls when it's posted or saved.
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
      const blob = await put(`market/${req.user!.id}.${type.ext}`, req.body, {
        access: 'public',
        addRandomSuffix: true,
        contentType: req.headers['content-type'],
        cacheControlMaxAge: 60 * 60 * 24 * 365,
      });

      checkUploadedUrl(blob.url, '/market/');
      res.status(201).json({ url: blob.url });
    } catch (error) {
      console.error('Upload item photo error:', error);
      res.status(500).json({ error: 'Failed to upload photo' });
    }
  }
);

// GET /marketplace/mine - The user's own items and the offers they've made
router.get('/mine', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;
    const userId = req.user!.id;

    const [items, offers] = await Promise.all([
      prisma.marketItem.findMany({
        where: { sellerId: userId, status: { not: MarketItemStatus.CANCELLED } },
        include: {
          seller: { select: sellerSelect },
          offers: {
            include: { buyer: { select: contactSelect } },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.marketOffer.findMany({
        where: { buyerId: userId },
        include: { item: { include: { seller: { select: contactSelect } } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    res.json({
      items: items.map((i) => ({ ...i, offers: hideBuyerContact(i.offers, i.status), expired: isStale(i) })),
      offers: offers.map((offer) => {
        const { item } = offer;
        const accepted = offer.status === InquiryStatus.ACCEPTED && item.status !== MarketItemStatus.REMOVED;
        return {
          ...offer,
          item: {
            ...item,
            expired: isStale(item),
            seller: { ...item.seller, phone: accepted ? item.seller.phone : null, email: accepted ? item.seller.email : null },
          },
        };
      }),
    });
  } catch (error) {
    console.error('Get my marketplace error:', error);
    res.status(500).json({ error: 'Failed to get your items' });
  }
});

// GET /marketplace/:id - Item details
router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const item = await prisma.marketItem.findUnique({
      where: { id: req.params.id },
      include: {
        seller: { select: contactSelect },
        offers: {
          include: { buyer: { select: contactSelect } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    const isOwner = item?.sellerId === req.user!.id;
    if (!item || (item.status === MarketItemStatus.REMOVED && !isOwner && !req.user!.isAdmin)) {
      return res.status(404).json({ error: 'Item not found' });
    }

    const userOffer = item.offers.find((o) => o.buyerId === req.user!.id);
    const isAccepted = userOffer?.status === InquiryStatus.ACCEPTED && item.status !== MarketItemStatus.REMOVED;

    // The seller's phone and email are shared only once they accept an offer.
    const canSeeContact = isOwner || isAccepted;
    const { offers, ...rest } = item;

    res.json({
      item: {
        ...rest,
        seller: {
          ...item.seller,
          phone: canSeeContact ? item.seller.phone : null,
          email: canSeeContact ? item.seller.email : null,
        },
        expired: isStale(item),
        isOwner,
        userOffer: userOffer
          ? {
              id: userOffer.id,
              status: userOffer.status,
              message: userOffer.message,
              offeredPrice: userOffer.offeredPrice,
              createdAt: userOffer.createdAt,
            }
          : null,
        offers: isOwner ? hideBuyerContact(offers, item.status) : [],
      },
    });
  } catch (error) {
    console.error('Get item error:', error);
    res.status(500).json({ error: 'Failed to get item' });
  }
});

// PATCH /marketplace/:id - Edit an item, put it on hold, mark it sold,
// relist it, or renew it (seller only)
router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = updateItemSchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);
    const { renew, ...fields } = validation.data;

    const item = await prisma.marketItem.findUnique({ where: { id: req.params.id } });
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    if (item.sellerId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the seller can edit this item' });
    }
    if (item.status === MarketItemStatus.CANCELLED || item.status === MarketItemStatus.REMOVED) {
      return res.status(400).json({ error: 'This item has been taken down' });
    }

    if (fields.photoUrls && !fields.photoUrls.every((url) => item.photoUrls.includes(url) || isUploadedBy(url, item.sellerId))) {
      return res.status(400).json({ error: 'Upload photos through the app' });
    }

    const data = normalize(fields, {
      price: fields.price ?? item.price,
      category: fields.category ?? item.category,
    });
    const update: Prisma.MarketItemUpdateInput = { ...data };

    // Relisting a sold or stale item puts it back at the top of browse.
    const relisting = data.status === MarketItemStatus.ACTIVE && item.status === MarketItemStatus.SOLD;
    if (renew || relisting) update.renewedAt = new Date();
    if (data.status === MarketItemStatus.SOLD && item.status !== MarketItemStatus.SOLD) update.soldAt = new Date();
    if (relisting) update.soldAt = null;

    let closed: Awaited<ReturnType<typeof pendingOffersOf>> = [];
    const updated = await prisma.$transaction(async (tx) => {
      // Selling an item closes out everyone still waiting.
      if (data.status === MarketItemStatus.SOLD && item.status !== MarketItemStatus.SOLD) {
        closed = await pendingOffersOf(tx, item.id);
        await tx.marketOffer.updateMany({
          where: { itemId: item.id, status: InquiryStatus.PENDING },
          data: { status: InquiryStatus.DECLINED },
        });
      }
      return tx.marketItem.update({
        where: { id: item.id },
        data: update,
        include: { seller: { select: sellerSelect } },
      });
    });

    if (data.photoUrls) {
      await deletePhotos(item.photoUrls.filter((url) => !data.photoUrls!.includes(url)));
    }

    await notifyDeclined(prisma, req.user!.id, closed, { sellerName: req.user!.name, itemTitle: item.title, itemId: item.id, reason: 'sold' });

    res.json({ item: updated });
  } catch (error) {
    console.error('Update item error:', error);
    res.status(500).json({ error: 'Failed to update item' });
  }
});

// DELETE /marketplace/:id - Take an item down (seller, or an admin)
router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const item = await prisma.marketItem.findUnique({ where: { id: req.params.id } });
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }

    const isOwner = item.sellerId === req.user!.id;
    if (!isOwner && !req.user!.isAdmin) {
      return res.status(403).json({ error: 'Only the seller can remove this item' });
    }
    const moderation = isOwner ? null : removalReason(req.body);
    if (moderation && 'error' in moderation) return res.status(400).json({ error: moderation.error });

    // An admin removal also hides contact details from accepted buyers. Photos
    // are kept so admins can still review reports.
    const closed = await pendingOffersOf(prisma, item.id);
    await prisma.$transaction([
      prisma.marketOffer.updateMany({
        where: { itemId: item.id, status: InquiryStatus.PENDING },
        data: { status: InquiryStatus.DECLINED },
      }),
      prisma.marketItem.update({
        where: { id: item.id },
        data: { status: isOwner ? MarketItemStatus.CANCELLED : MarketItemStatus.REMOVED },
      }),
    ]);

    await notifyDeclined(prisma, req.user!.id, closed, { sellerName: req.user!.name, itemTitle: item.title, itemId: item.id, reason: 'removed' });
    if (moderation) {
      await afterModeratorRemoval(prisma, req.user!.id, {
        ownerId: item.sellerId, what: `marketplace item "${item.title}"`, reason: moderation.reason,
        link: `/marketplace/${item.id}`, target: { reportedItemId: item.id },
      });
    }

    res.json({ message: 'Item removed' });
  } catch (error) {
    console.error('Remove item error:', error);
    res.status(500).json({ error: 'Failed to remove item' });
  }
});

// POST /marketplace/:id/offers - Make an offer or ask about an item
router.post('/:id/offers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const hit = await consume(prisma, `contact:${req.user!.id}`, LIMITS.contact);
    if (!hit.allowed) return tooMany(res, hit.retryAfterSec, 'You’ve sent a lot of messages. Try again later.');

    const validation = offerSchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);

    const buyerId = req.user!.id;
    const item = await prisma.marketItem.findUnique({
      where: { id: req.params.id },
      include: { seller: { select: notifySelect } },
    });

    if (!item || item.status === MarketItemStatus.REMOVED) {
      return res.status(404).json({ error: 'Item not found' });
    }
    if (!isOpen(item)) {
      return res.status(400).json({ error: 'Item is no longer available' });
    }
    if (item.sellerId === buyerId) {
      return res.status(400).json({ error: 'Cannot make an offer on your own item' });
    }
    if (!(await hasProfilePhoto(prisma, buyerId))) {
      return res.status(403).json({ error: 'Add a profile photo before reaching out' });
    }

    // Only negotiable items take a counter-price; otherwise it's the asking price.
    const offeredPrice = item.negotiable && item.price > 0 ? (validation.data.offeredPrice ?? null) : null;

    let offer;
    try {
      offer = await prisma.marketOffer.create({
        data: { itemId: item.id, buyerId, message: validation.data.message, offeredPrice },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return res.status(400).json({ error: 'You have already made an offer on this item' });
      }
      throw error;
    }

    const what =
      offeredPrice != null
        ? `offered $${offeredPrice} for`
        : item.price === 0
          ? 'would like'
          : 'is interested in';
    await notify(prisma, buyerId, [{
      userId: item.sellerId,
      type: 'MARKET_OFFER_RECEIVED',
      message: `${req.user!.name} ${what} "${item.title}"`,
      link: `/marketplace/${item.id}`,
    }], { email: false });

    // Awaited so the function isn't frozen mid-send, but a failed email never
    // fails the offer.
    if (item.seller.emailNotifications) {
      try {
        await sendMarketOfferEmail(item.seller.email, {
          buyerName: req.user!.name,
          itemTitle: item.title,
          message: offer.message,
          offeredPrice,
          askingPrice: item.price,
          itemId: item.id,
        });
      } catch (emailError) {
        console.error('Offer email error:', emailError);
      }
    }

    res.status(201).json({ message: 'Offer sent', offer });
  } catch (error) {
    console.error('Create offer error:', error);
    res.status(500).json({ error: 'Failed to send offer' });
  }
});

// PATCH /marketplace/:id/offers/:offerId - Accept or decline an offer
router.patch('/:id/offers/:offerId', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = updateOfferSchema.safeParse(req.body);
    if (!validation.success) return validationError(res, validation.error);
    const { status } = validation.data;
    const { id: itemId, offerId } = req.params;

    const item = await prisma.marketItem.findUnique({ where: { id: itemId } });
    if (!item) {
      return res.status(404).json({ error: 'Item not found' });
    }
    if (item.sellerId !== req.user!.id) {
      return res.status(403).json({ error: 'Only the seller can manage offers' });
    }
    if (status === InquiryStatus.ACCEPTED && !isOpen(item)) {
      return res.status(400).json({ error: 'Item is no longer available' });
    }

    const offer = await prisma.marketOffer.findUnique({
      where: { id: offerId },
      include: { buyer: { select: notifySelect } },
    });
    if (!offer || offer.itemId !== itemId) {
      return res.status(404).json({ error: 'Offer not found' });
    }
    if (offer.status !== InquiryStatus.PENDING) {
      return res.status(400).json({ error: 'Offer has already been answered' });
    }

    // Accepting swaps contact details so they can set up pickup. It doesn't
    // sell the item; the seller marks it sold once it's handed over.
    await prisma.marketOffer.update({ where: { id: offerId }, data: { status } });

    if (status === InquiryStatus.ACCEPTED) {
      await notify(prisma, req.user!.id, [{
        userId: offer.buyerId,
        type: 'MARKET_OFFER_ACCEPTED',
        message: `${req.user!.name} accepted your offer on "${item.title}"`,
        link: `/marketplace/${itemId}`,
      }], { email: false });
      if (offer.buyer.emailNotifications) {
        try {
          await sendMarketOfferAcceptedEmail(offer.buyer.email, {
            sellerName: req.user!.name,
            itemTitle: item.title,
            itemId,
          });
        } catch (emailError) {
          console.error('Offer accepted email error:', emailError);
        }
      }
    } else {
      await notifyDeclined(prisma, req.user!.id, [offer], { sellerName: req.user!.name, itemTitle: item.title, itemId, reason: 'declined' });
    }

    res.json({ message: status === InquiryStatus.ACCEPTED ? 'Offer accepted' : 'Offer declined' });
  } catch (error) {
    console.error('Update offer error:', error);
    res.status(500).json({ error: 'Failed to update offer' });
  }
});

// DELETE /marketplace/:id/offers - Withdraw your own offer
router.delete('/:id/offers', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const offer = await prisma.marketOffer.findFirst({
      where: { itemId: req.params.id, buyerId: req.user!.id },
    });

    if (!offer) {
      return res.status(404).json({ error: 'Offer not found' });
    }
    // A decline is final, so someone can't keep re-asking.
    if (offer.status === InquiryStatus.DECLINED) {
      return res.status(400).json({ error: 'This offer was already declined' });
    }

    await prisma.marketOffer.delete({ where: { id: offer.id } });

    res.json({ message: 'Offer withdrawn' });
  } catch (error) {
    console.error('Withdraw offer error:', error);
    res.status(500).json({ error: 'Failed to withdraw offer' });
  }
});

export default router;
