import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { accountAllowed } from '../services/access.js';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    name: string;
    isAdmin: boolean;
    isVerified: boolean;
    avatarUrl: string | null;
    blockedFeatures: string[];
  };
}

// The signed-in user behind a Bearer token, or null when there is none or it's
// no longer valid. Used where signing in is optional.
export async function optionalUser(req: Request): Promise<AuthenticatedRequest['user'] | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return null;
  try {
    const decoded = jwt.verify(authHeader.split(' ')[1], process.env.JWT_SECRET!, { algorithms: ['HS256'] }) as { userId: string; tv?: number };
    const user = await loadUser(req.app.locals.prisma, decoded.userId);
    if (!user || !accountAllowed(user) || !user.isVerified || (decoded.tv ?? 0) !== user.tokenVersion) return null;
    const { tokenVersion, externalAccessAllowed, disabledAt, ...rest } = user;
    return rest;
  } catch {
    return null;
  }
}

function loadUser(prisma: PrismaClient, id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      isAdmin: true,
      isVerified: true,
      avatarUrl: true,
      tokenVersion: true,
      externalAccessAllowed: true,
      disabledAt: true,
      blockedFeatures: true,
    },
  });
}

export const authMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    // Already checked earlier in this request (e.g. by a section gate)
    if (req.user) return next();

    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET!, { algorithms: ['HS256'] }) as { userId: string; tv?: number };
    
    const user = await loadUser(req.app.locals.prisma, decoded.userId);

    if (!user) {
      return res.status(401).json({ error: 'User not found' });
    }

    // Tokens from before tokenVersion existed carry no tv and count as version 0
    if (!accountAllowed(user) || !user.isVerified || (decoded.tv ?? 0) !== user.tokenVersion) {
      return res.status(401).json({ error: 'Your session has ended. Please sign in again.' });
    }

    const { tokenVersion, externalAccessAllowed, disabledAt, ...rest } = user;
    req.user = rest;
    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    next(error);
  }
};

export const adminMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user?.isAdmin) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};
