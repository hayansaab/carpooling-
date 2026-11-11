import { PrismaClient } from '@prisma/client';
import { RequestHandler } from 'express';

export const FEATURE_KEYS = ['rides', 'housing', 'marketplace', 'lostFound', 'events'] as const;
export type FeatureKey = typeof FEATURE_KEYS[number];

export async function getFeatures(prisma: PrismaClient) {
  const rows = await prisma.siteFeature.findMany();
  return Object.fromEntries(FEATURE_KEYS.map((key) => [key, rows.find((row) => row.key === key)?.enabled ?? true])) as Record<FeatureKey, boolean>;
}

export function requireFeature(key: FeatureKey): RequestHandler {
  return async (req, res, next) => {
    try {
      const feature = await req.app.locals.prisma.siteFeature.findUnique({ where: { key } });
      if (feature?.enabled === false) return res.status(403).json({ error: 'This section is currently turned off.', code: 'FEATURE_DISABLED' });
      next();
    } catch (error) {
      next(error);
    }
  };
}
