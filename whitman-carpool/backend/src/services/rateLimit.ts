import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

export interface Limit {
  limit: number;
  windowSec: number;
}

// Per-IP limits are loose because campus Wi-Fi shares one public address;
// the per-account limits do the real protecting.
export const LIMITS = {
  loginIp: { limit: 100, windowSec: 15 * 60 },
  loginEmail: { limit: 10, windowSec: 15 * 60 },
  codeCheckIp: { limit: 60, windowSec: 15 * 60 },
  codeCheckEmail: { limit: 10, windowSec: 60 * 60 },
  sendCode: { limit: 5, windowSec: 60 * 60 }, // per user and purpose: emails carrying a code
  forgotIp: { limit: 30, windowSec: 60 * 60 },
  registerIp: { limit: 30, windowSec: 60 * 60 },
  photoUpload: { limit: 60, windowSec: 60 * 60 }, // per user, housing + marketplace + lost & found
  avatarUpload: { limit: 20, windowSec: 60 * 60 },
  contact: { limit: 30, windowSec: 60 * 60 }, // per user: inquiries, offers and reports
  message: { limit: 200, windowSec: 60 * 60 }, // per user: inbox messages
  assistant: { limit: 60, windowSec: 60 * 60 }, // per user: questions to the duck
  feedback: { limit: 10, windowSec: 60 * 60 }, // per user: feedback for the admins
} satisfies Record<string, Limit>;

// Vercel's edge overwrites these headers with the real client address, so they can be
// trusted there. Anywhere else use the socket, so a client can't pick its own key.
export function clientIp(req: Request): string {
  let ip: string | undefined;
  if (process.env.VERCEL) {
    const real = req.headers['x-real-ip'];
    const fwd = req.headers['x-forwarded-for'];
    if (typeof real === 'string' && real) ip = real.trim();
    else if (typeof fwd === 'string' && fwd) ip = fwd.split(',')[0].trim();
  }
  ip = ip || req.socket.remoteAddress || 'unknown';
  // One IPv6 client usually owns a whole /64, so count it as one address
  if (ip.includes(':') && !ip.startsWith('::ffff:')) {
    return ip.split(':').slice(0, 4).join(':') + '::/64';
  }
  return ip;
}

const secondsUntil = (d: Date) => Math.max(1, Math.ceil((d.getTime() - Date.now()) / 1000));

// Counts one hit atomically (safe across instances) and reports whether it was within the limit.
export async function consume(prisma: PrismaClient, key: string, { limit, windowSec }: Limit) {
  const rows = await prisma.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, NOW() + (${windowSec}::int * INTERVAL '1 second'))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" <= NOW() THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= NOW() THEN EXCLUDED."resetAt" ELSE "RateLimit"."resetAt" END
    RETURNING "count", "resetAt"`;
  const { count, resetAt } = rows[0];

  // Occasionally sweep expired rows so the table doesn't grow forever
  if (Math.random() < 0.01) {
    await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: new Date() } } }).catch(() => {});
  }

  return { allowed: Number(count) <= limit, retryAfterSec: secondsUntil(new Date(resetAt)) };
}

export async function clearLimit(prisma: PrismaClient, key: string) {
  await prisma.rateLimit.deleteMany({ where: { key } });
}

export function tooMany(
  res: Response,
  retryAfterSec: number,
  message = 'Too many attempts. Please wait a few minutes and try again.'
) {
  res.set('Retry-After', String(retryAfterSec));
  return res.status(429).json({ error: message });
}
