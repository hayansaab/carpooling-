import express from 'express';
import path from 'path';
import cors from 'cors';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

// Routes
import authRoutes from './routes/auth.js';
import rideRoutes from './routes/rides.js';
import rideRequestRoutes from './routes/rideRequests.js';
import userRoutes from './routes/users.js';
import adminRoutes from './routes/admin.js';
import reportRoutes from './routes/reports.js';
import housingRoutes from './routes/housing.js';
import marketplaceRoutes from './routes/marketplace.js';
import lostFoundRoutes from './routes/lostFound.js';
import notificationRoutes from './routes/notifications.js';
import conversationRoutes from './routes/conversations.js';
import { getFeatures, requireFeature } from './services/features.js';
import { optionalUser } from './middleware/auth.js';
import assistantRoutes from './routes/assistant.js';

dotenv.config();

// Anyone who knows the JWT secret can sign in as any user, so refuse to run
// deployed with a missing, short, or published placeholder secret.
const WEAK_SECRETS = [
  'change-me-to-a-strong-random-secret',
  'your-super-secret-jwt-key-change-in-production',
  'your-secure-secret-key',
];
const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32 || WEAK_SECRETS.includes(jwtSecret)) {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is missing or weak; set a random secret of 32+ characters');
  }
  console.warn('⚠️  JWT_SECRET is weak; fine for local development only');
}

const app = express();
app.disable('x-powered-by');
const prisma = new PrismaClient();
const PORT = process.env.PORT || 3001;

// Middleware
// The iOS app (Capacitor) serves the frontend from capacitor://localhost and
// calls the API cross-origin. Auth is a bearer token, not a cookie.
app.use(cors({
  origin: [process.env.FRONTEND_URL || 'http://localhost:5173', 'capacitor://localhost'],
  credentials: true,
}));
app.use(express.json());

// Make prisma available to routes
app.locals.prisma = prisma;

// Health check
const healthCheck = (_req: express.Request, res: express.Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
};
app.get('/api/health', healthCheck);
app.get('/health', healthCheck);

// API Routes
// Site-wide sections, plus the sections an admin blocked for the signed-in member
app.get('/api/settings', async (req, res, next) => {
  try {
    const user = await optionalUser(req);
    const blockedFeatures = user && !user.isAdmin ? user.blockedFeatures : [];
    res.set('Cache-Control', 'no-store').json({ features: await getFeatures(prisma), blockedFeatures });
  } catch (error) { next(error); }
});
app.use('/api/auth', authRoutes);
app.use('/api/rides', requireFeature('rides'), rideRoutes);
app.use('/api/ride-requests', requireFeature('rides'), rideRequestRoutes);
app.use('/api/users/me/rides', requireFeature('rides'));
app.use('/api/users', userRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/housing', requireFeature('housing'), housingRoutes);
app.use('/api/marketplace', requireFeature('marketplace'), marketplaceRoutes);
app.use('/api/lost-found', requireFeature('lostFound'), lostFoundRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/assistant', assistantRoutes);

// Error handling middleware
app.use((err: Error & { type?: string }, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'That file is too large.' });
  }
  console.error('Error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// The existing single-server deployment still serves the built frontend locally.
if (!process.env.VERCEL) {
  const frontendPath = path.join(__dirname, '../../frontend/dist');
  app.use(express.static(frontendPath));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(frontendPath, 'index.html'));
  });
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down gracefully');
  await prisma.$disconnect();
  process.exit(0);
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`🦆 Quack API running on http://localhost:${PORT}`);
  });
}

export { app, prisma };
export default app;
