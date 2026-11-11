import { Router, Request, Response } from 'express';
import { randomInt, timingSafeEqual } from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { Prisma, PrismaClient, User } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { sendVerificationEmail, sendPasswordResetEmail, EmailSendError } from '../services/email.js';
import { consume, clearLimit, clientIp, tooMany, LIMITS } from '../services/rateLimit.js';

import { accountAllowed } from '../services/access.js';

const router = Router();

// Emails are trimmed and lowercased before validation, so case and stray spaces don't matter
const emailField = z.string().trim().toLowerCase().email().max(254);

// Validation schemas
const registerSchema = z.object({
  email: emailField.refine(
    (email) => email.endsWith('@whitman.edu'),
    { message: 'Must use a Whitman College email address' }
  ),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  classYear: z.number().int().min(2020).max(2030).optional(),
  major: z.string().max(100).optional(),
  pronouns: z.string().max(50).optional(),
});

const loginSchema = z.object({
  email: emailField,
  password: z.string().max(128),
});

// Bcrypt hash of a throwaway password, compared against when the account doesn't exist
// so a failed login takes the same time either way.
const DUMMY_HASH = '$2a$12$ll8hcV3.TAendJPtzFNwJOp7aDuPhLZ11T41KQ8Zy9l3XEJj2Ogny';

const MAX_CODE_ATTEMPTS = 5;

// The token carries tokenVersion so bumping it (e.g. on password reset) signs out old sessions
const generateToken = (user: { id: string; tokenVersion: number }): string => {
  return jwt.sign(
    { userId: user.id, tv: user.tokenVersion },
    process.env.JWT_SECRET!,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d', algorithm: 'HS256' } as jwt.SignOptions
  );
};

// Reuse the user's current code while it still has a couple of minutes and guesses left, so that
// requesting another email (e.g. signing in twice) doesn't invalidate the code already sent.
const issueCode = async (
  prisma: PrismaClient,
  user: Pick<User, 'id' | 'verificationCode' | 'verificationCodeExpiresAt' | 'verificationAttempts'>
): Promise<string> => {
  if (
    user.verificationCode &&
    user.verificationAttempts < MAX_CODE_ATTEMPTS &&
    user.verificationCodeExpiresAt &&
    user.verificationCodeExpiresAt.getTime() - Date.now() > 2 * 60 * 1000
  ) {
    return user.verificationCode;
  }
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
  await prisma.user.update({
    where: { id: user.id },
    data: {
      verificationCode: code,
      verificationAttempts: 0,
      verificationCodeExpiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 mins
    }
  });
  return code;
};

// Each code email counts against a per-user budget, checked before a code is issued so
// asking for new codes can't be used to refill the guess allowance.
const mayEmailCode = async (prisma: PrismaClient, userId: string, purpose: 'verify' | 'reset') =>
  (await consume(prisma, `send-code:${purpose}:${userId}`, LIMITS.sendCode)).allowed;

const codesMatch = (stored: string, given: string) =>
  stored.length === given.length && timingSafeEqual(Buffer.from(stored), Buffer.from(given));

// Uses up one guess before comparing; the conditional update keeps parallel guesses within the cap.
const checkCode = async (
  prisma: PrismaClient,
  user: User | null,
  code: string
): Promise<'ok' | 'invalid' | 'expired' | 'locked'> => {
  if (!user?.verificationCode) return 'invalid';
  if (!user.verificationCodeExpiresAt || user.verificationCodeExpiresAt <= new Date()) return 'expired';
  const { count } = await prisma.user.updateMany({
    where: { id: user.id, verificationCode: user.verificationCode, verificationAttempts: { lt: MAX_CODE_ATTEMPTS } },
    data: { verificationAttempts: { increment: 1 } },
  });
  if (count === 0) return 'locked';
  return codesMatch(user.verificationCode, code) ? 'ok' : 'invalid';
};

// /verify and /reset-password share these counters, across every code a user is sent.
// Returns seconds to wait, or 0 if the check may go ahead.
const codeCheckWait = async (prisma: PrismaClient, req: Request, email: string): Promise<number> => {
  const ip = await consume(prisma, `code-check:ip:${clientIp(req)}`, LIMITS.codeCheckIp);
  if (!ip.allowed) return ip.retryAfterSec;
  const byEmail = await consume(prisma, `code-check:email:${email.toLowerCase()}`, LIMITS.codeCheckEmail);
  return byEmail.allowed ? 0 : byEmail.retryAfterSec;
};

// New accounts are stored lowercase, but older ones may have mixed case, so match case-insensitively.
// If several rows differ only by case, prefer the exact lowercase one, then the oldest.
const findUserByEmail = async (prisma: PrismaClient, email: string): Promise<User | null> => {
  const matches = await prisma.user.findMany({
    where: { email: { equals: email, mode: 'insensitive' } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return matches.find((u) => u.email === email) ?? matches[0] ?? null;
};

const loginKey = (email: string) => `login:email:${email.toLowerCase()}`;

// POST /auth/register
router.post('/register', async (req: Request, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = registerSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const { email, password, name, classYear, major, pronouns } = validation.data;

    const ipHit = await consume(prisma, `register:ip:${clientIp(req)}`, LIMITS.registerIp);
    if (!ipHit.allowed) return tooMany(res, ipHit.retryAfterSec);

    // Check if user exists
    const existingUser = await findUserByEmail(prisma, email);

    if (existingUser) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);

    // Create user
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        name,
        classYear,
        major,
        pronouns,
      },
      select: {
        id: true,
        email: true,
        name: true,
        classYear: true,
        major: true,
        pronouns: true,
        isVerified: true,
        avatarUrl: true,
        isAdmin: true,
        createdAt: true,
      },
    });

    const code = await issueCode(prisma, { id: user.id, verificationCode: null, verificationCodeExpiresAt: null, verificationAttempts: 0 });
    try {
      await sendVerificationEmail(user.email, code);
    } catch (error) {
      if (error instanceof EmailSendError) {
        return res.status(502).json({
          error: "Your account was created, but we couldn't send the verification email. Please try signing in again in a few minutes.",
        });
      }
      throw error;
    }

    res.status(201).json({
      message: 'Registration successful',
      status: 'pending_verification',
      email: user.email,
    });
  } catch (error) {
    // Two sign-ups for the same email at once: the second hits the unique constraint
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return res.status(409).json({ error: 'Email already registered' });
    }
    console.error('Register error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// POST /auth/login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = loginSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const { email, password } = validation.data;

    const ipHit = await consume(prisma, `login:ip:${clientIp(req)}`, LIMITS.loginIp);
    if (!ipHit.allowed) return tooMany(res, ipHit.retryAfterSec);
    // Counted up front so a parallel burst can't slip past; cleared on a correct password
    const emailHit = await consume(prisma, loginKey(email), LIMITS.loginEmail);
    if (!emailHit.allowed) {
      return tooMany(res, emailHit.retryAfterSec, 'Too many sign-in attempts. Try again in a few minutes or reset your password.');
    }

    // Find user
    const user = await findUserByEmail(prisma, email);

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (!accountAllowed(user)) {
      return res.status(403).json({ error: 'This account does not have access. Please contact an administrator.' });
    }

    await clearLimit(prisma, loginKey(email));

    // Check if verified
    if (!user.isVerified) {
      // Past the email budget, the code already sent is still the one to use
      if (await mayEmailCode(prisma, user.id, 'verify')) {
        const code = await issueCode(prisma, user);
        try {
          await sendVerificationEmail(user.email, code);
        } catch (error) {
          if (error instanceof EmailSendError) {
            return res.status(502).json({
              error: "We couldn't send your verification email. Please try again in a few minutes.",
            });
          }
          throw error;
        }
      }


      return res.json({
        message: 'Verification required',
        status: 'pending_verification',
        email: user.email,
      });
    }

    const token = generateToken(user);

    res.json({
      message: 'Login successful',
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        classYear: user.classYear,
        major: user.major,
        pronouns: user.pronouns,
        isVerified: user.isVerified,
        avatarUrl: user.avatarUrl,
        isAdmin: user.isAdmin,
        timeZone: user.timeZone,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

const verifySchema = z.object({
  email: emailField,
  code: z.string().length(6),
});

// POST /auth/verify
router.post('/verify', async (req: Request, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = verifySchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const { email, code } = validation.data;

    const wait = await codeCheckWait(prisma, req, email);
    if (wait) return tooMany(res, wait);

    const user = await findUserByEmail(prisma, email);

    // Unknown and already-verified accounts get the same answer as a wrong code
    const result = await checkCode(prisma, user && accountAllowed(user) && !user.isVerified ? user : null, code);
    if (result === 'locked') {
      return res.status(400).json({ error: 'Too many incorrect codes. Sign in again to get a new code.' });
    }
    if (result === 'expired') {
      return res.status(400).json({ error: 'Verification code expired' });
    }
    if (result === 'invalid') {
      return res.status(400).json({ error: 'Invalid verification code' });
    }

    // Verify user; conditional on the code so it can only be used once
    const { count } = await prisma.user.updateMany({
      where: { id: user!.id, verificationCode: user!.verificationCode, disabledAt: null, tokenVersion: user!.tokenVersion },
      data: {
        isVerified: true,
        verificationCode: null,
        verificationCodeExpiresAt: null,
        verificationAttempts: 0,
      },
    });
    if (count === 0) {
      return res.status(400).json({ error: 'Invalid verification code' });
    }
    const updatedUser = await prisma.user.findUniqueOrThrow({ where: { id: user!.id } });

    const token = generateToken(updatedUser);

    res.json({
      message: 'Verification successful',
      token,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        classYear: updatedUser.classYear,
        major: updatedUser.major,
        pronouns: updatedUser.pronouns,
        isVerified: updatedUser.isVerified,
        avatarUrl: updatedUser.avatarUrl,
        isAdmin: updatedUser.isAdmin,
        timeZone: updatedUser.timeZone,
      },
    });
  } catch (error) {
    console.error('Verify error:', error);
    res.status(500).json({ error: 'Verification failed' });
  }
});

const forgotPasswordSchema = z.object({
  email: emailField,
});

const resetPasswordSchema = z.object({
  email: emailField,
  code: z.string().length(6),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

// POST /auth/forgot-password
router.post('/forgot-password', async (req: Request, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = forgotPasswordSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: validation.error.errors
      });
    }

    const { email } = validation.data;

    const ipHit = await consume(prisma, `forgot:ip:${clientIp(req)}`, LIMITS.forgotIp);
    if (!ipHit.allowed) return tooMany(res, ipHit.retryAfterSec);

    const user = await findUserByEmail(prisma, email);

    // Respond the same way whether or not the account exists, so this can't be used to look up emails.
    // Past the email budget, the code already sent is still the one to use.
    if (user && accountAllowed(user) && (await mayEmailCode(prisma, user.id, 'reset'))) {
      const code = await issueCode(prisma, user);
      await sendPasswordResetEmail(user.email, code);
    }

    res.json({ message: 'If an account exists for that email, a reset code has been sent' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Could not send reset code' });
  }
});

// POST /auth/reset-password
router.post('/reset-password', async (req: Request, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const validation = resetPasswordSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: validation.error.errors[0]?.message || 'Validation failed',
        details: validation.error.errors
      });
    }

    const { email, code, password } = validation.data;

    const wait = await codeCheckWait(prisma, req, email);
    if (wait) return tooMany(res, wait);

    const user = await findUserByEmail(prisma, email);

    const result = await checkCode(prisma, user && accountAllowed(user) ? user : null, code);
    if (result === 'locked') {
      return res.status(400).json({ error: 'Too many incorrect codes. Request a new reset code.' });
    }
    if (result === 'expired') {
      return res.status(400).json({ error: 'Reset code expired' });
    }
    if (result === 'invalid') {
      return res.status(400).json({ error: 'Invalid reset code' });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Receiving the code proves the user owns the email, so this also verifies the account.
    // Bumping tokenVersion signs out every existing session.
    const { count } = await prisma.user.updateMany({
      where: { id: user!.id, verificationCode: user!.verificationCode, disabledAt: null, tokenVersion: user!.tokenVersion },
      data: {
        passwordHash,
        isVerified: true,
        verificationCode: null,
        verificationCodeExpiresAt: null,
        verificationAttempts: 0,
        tokenVersion: { increment: 1 },
      },
    });
    if (count === 0) {
      return res.status(400).json({ error: 'Invalid reset code' });
    }
    await clearLimit(prisma, loginKey(email));
    const updatedUser = await prisma.user.findUniqueOrThrow({ where: { id: user!.id } });

    const token = generateToken(updatedUser);

    res.json({
      message: 'Password reset successful',
      token,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        classYear: updatedUser.classYear,
        major: updatedUser.major,
        pronouns: updatedUser.pronouns,
        isVerified: updatedUser.isVerified,
        avatarUrl: updatedUser.avatarUrl,
        isAdmin: updatedUser.isAdmin,
        timeZone: updatedUser.timeZone,
      },
    });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Password reset failed' });
  }
});

// GET /auth/me - Get current user
router.get('/me', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        classYear: true,
        major: true,
        pronouns: true,
        isVerified: true,
        avatarUrl: true,
        isAdmin: true,
        emailNotifications: true,
        timeZone: true,
        createdAt: true,
      },
    });

    res.json({ user });
  } catch (error) {
    console.error('Get me error:', error);
    res.status(500).json({ error: 'Failed to get user' });
  }
});

export default router;
