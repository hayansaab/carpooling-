import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { sendVerificationEmail, sendPasswordResetEmail, EmailSendError } from '../services/email.js';

const router = Router();

// Validation schemas
const registerSchema = z.object({
  email: z.string().email().refine(
    (email) => email.endsWith('@whitman.edu'),
    { message: 'Must use a Whitman College email address' }
  ),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  classYear: z.number().int().min(2020).max(2030).optional(),
  major: z.string().optional(),
  pronouns: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

// Generate JWT token
const generateToken = (userId: string): string => {
  return jwt.sign(
    { userId },
    process.env.JWT_SECRET!,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' } as jwt.SignOptions
  );
};

// Reuse the user's current code while it still has a couple of minutes left, so that
// requesting another email (e.g. signing in twice) doesn't invalidate the code already sent.
const issueCode = async (
  prisma: PrismaClient,
  user: { id: string; verificationCode: string | null; verificationCodeExpiresAt: Date | null }
): Promise<string> => {
  if (
    user.verificationCode &&
    user.verificationCodeExpiresAt &&
    user.verificationCodeExpiresAt.getTime() - Date.now() > 2 * 60 * 1000
  ) {
    return user.verificationCode;
  }
  const code = Math.floor(100000 + Math.random() * 900000).toString();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      verificationCode: code,
      verificationCodeExpiresAt: new Date(Date.now() + 10 * 60 * 1000), // 10 mins
    }
  });
  return code;
};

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

    // Check if user exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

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

    const code = await issueCode(prisma, { id: user.id, verificationCode: null, verificationCodeExpiresAt: null });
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

    // Find user
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Verify password
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Check if verified
    if (!user.isVerified) {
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


      return res.json({
        message: 'Verification required',
        status: 'pending_verification',
        email: user.email,
      });
    }

    const token = generateToken(user.id);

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
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

const verifySchema = z.object({
  email: z.string().email(),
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

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return res.status(400).json({ error: 'Invalid user' });
    }

    if (user.isVerified) {
      return res.status(400).json({ error: 'User already verified' });
    }

    if (user.verificationCode !== code) {
      return res.status(400).json({ error: 'Invalid verification code' });
    }

    if (!user.verificationCodeExpiresAt || user.verificationCodeExpiresAt < new Date()) {
      return res.status(400).json({ error: 'Verification code expired' });
    }

    // Verify user
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        isVerified: true,
        verificationCode: null,
        verificationCodeExpiresAt: null,
      },
    });

    const token = generateToken(updatedUser.id);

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
      },
    });
  } catch (error) {
    console.error('Verify error:', error);
    res.status(500).json({ error: 'Verification failed' });
  }
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  email: z.string().email(),
  code: z.string().length(6),
  password: z.string().min(8, 'Password must be at least 8 characters'),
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

    const user = await prisma.user.findUnique({
      where: { email },
    });

    // Respond the same way whether or not the account exists, so this can't be used to look up emails
    if (user) {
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

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.verificationCode || user.verificationCode !== code) {
      return res.status(400).json({ error: 'Invalid reset code' });
    }

    if (!user.verificationCodeExpiresAt || user.verificationCodeExpiresAt < new Date()) {
      return res.status(400).json({ error: 'Reset code expired' });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Receiving the code proves the user owns the email, so this also verifies the account
    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        isVerified: true,
        verificationCode: null,
        verificationCodeExpiresAt: null,
      },
    });

    const token = generateToken(updatedUser.id);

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
