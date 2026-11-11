import { PrismaClient } from '@prisma/client';
import { RequestHandler } from 'express';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';

export const FEATURE_KEYS = ['rides', 'housing', 'marketplace', 'lostFound', 'events'] as const;
export type FeatureKey = typeof FEATURE_KEYS[number];

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  rides: 'Rides', housing: 'Housing', marketplace: 'Marketplace', lostFound: 'Lost & found', events: 'Events',
};

export async function getFeatures(prisma: PrismaClient) {
  const rows = await prisma.siteFeature.findMany();
  return Object.fromEntries(FEATURE_KEYS.map((key) => [key, rows.find((row) => row.key === key)?.enabled ?? true])) as Record<FeatureKey, boolean>;
}

// Admins always keep access; for everyone else, a section is open unless an
// admin has blocked it for them.
export function memberCanUse(user: { isAdmin: boolean; blockedFeatures: string[] }, key: FeatureKey): boolean {
  return user.isAdmin || !user.blockedFeatures.includes(key);
}

export function blockedResponse(key: FeatureKey) {
  return { error: `You don’t have access to ${FEATURE_LABELS[key]}. Contact a Quack admin if you think this is a mistake.`, code: 'FEATURE_BLOCKED' };
}

// Gates a section: it must be on site-wide and open to the signed-in member.
export function requireFeature(key: FeatureKey): RequestHandler {
  return async (req, res, next) => {
    try {
      const feature = await req.app.locals.prisma.siteFeature.findUnique({ where: { key } });
      if (feature?.enabled === false) return res.status(403).json({ error: 'This section is currently turned off.', code: 'FEATURE_DISABLED' });
      await authMiddleware(req as AuthenticatedRequest, res, () => {
        const user = (req as AuthenticatedRequest).user!;
        if (!memberCanUse(user, key)) return res.status(403).json(blockedResponse(key));
        next();
      });
    } catch (error) {
      next(error);
    }
  };
}
