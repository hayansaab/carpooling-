import { Router, Response } from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { authMiddleware, AuthenticatedRequest } from '../middleware/auth.js';
import { consume, tooMany, LIMITS } from '../services/rateLimit.js';
import { askAssistant, wordCount, MAX_QUESTION_WORDS } from '../services/assistant.js';

const router = Router();

router.use(authMiddleware);

const pathSchema = z.string().max(200).regex(/^\//);

const chatSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(2000) }))
    .min(1)
    .max(30)
    .refine((m) => m[m.length - 1].role === 'user', { message: 'Last message must be from the user' })
    .refine((m) => wordCount(m[m.length - 1].content) <= MAX_QUESTION_WORDS, {
      message: `Keep questions to ${MAX_QUESTION_WORDS} words or fewer`,
    }),
  page: z.object({ path: pathSchema, title: z.string().max(100).optional() }),
});

const feedbackSchema = z.object({
  kind: z.enum(['BUG', 'IDEA', 'QUESTION', 'OTHER']),
  message: z.string().trim().min(5).max(2000),
  page: pathSchema.optional(),
});

// POST /assistant/chat - Ask the duck
router.post('/chat', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const hit = await consume(prisma, `assistant:${req.user!.id}`, LIMITS.assistant);
    if (!hit.allowed) return tooMany(res, hit.retryAfterSec, 'I need a little rest. Ask me again in a bit!');

    const validation = chatSchema.safeParse(req.body);
    if (!validation.success) {
      const tooLong = validation.error.errors.find((e) => e.message.startsWith('Keep questions'));
      return res.status(400).json({ error: tooLong?.message ?? 'Validation failed', details: validation.error.errors });
    }
    const { messages, page } = validation.data;

    // Only the most recent turns go to the model.
    const answer = await askAssistant(messages.slice(-12), page, req.user!);

    let feedbackSent = false;
    if (answer.feedback) {
      const fb = await consume(prisma, `feedback:${req.user!.id}`, LIMITS.feedback);
      if (fb.allowed) {
        await prisma.feedback.create({
          data: { userId: req.user!.id, kind: answer.feedback.kind, message: answer.feedback.message, page: page.path },
        });
        feedbackSent = true;
      } else {
        answer.reply = 'You’ve sent the admins a lot of feedback already. Try again a bit later!';
      }
    }

    res.json({ reply: answer.reply, source: answer.source, feedbackSent });
  } catch (error) {
    console.error('Assistant chat error:', error);
    res.status(500).json({ error: 'The duck is having trouble right now' });
  }
});

// POST /assistant/feedback - Send feedback straight to the admins
router.post('/feedback', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const prisma: PrismaClient = req.app.locals.prisma;

    const hit = await consume(prisma, `feedback:${req.user!.id}`, LIMITS.feedback);
    if (!hit.allowed) return tooMany(res, hit.retryAfterSec, 'You’ve sent a lot of feedback. Try again later.');

    const validation = feedbackSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({ error: 'Validation failed', details: validation.error.errors });
    }

    const { kind, message, page } = validation.data;
    await prisma.feedback.create({ data: { userId: req.user!.id, kind, message, page } });

    res.status(201).json({ message: 'Thanks! The admins will take a look.' });
  } catch (error) {
    console.error('Create feedback error:', error);
    res.status(500).json({ error: 'Failed to send feedback' });
  }
});

export default router;
