import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth, requireRole } from '../middleware/auth';
import { signalDownHandler, signalUpHandler } from './signal.controller';

export const signalRouter = Router();

// Tighter limiter than the global one — a compromised admin token shouldn't
// be able to spam broadcasts to every connected user.
const signalLimiter = rateLimit({ windowMs: 60 * 1000, max: 30 });

/**
 * @openapi
 * /signal/up:
 *   post:
 *     summary: Broadcast an "up" signal to all connected users (admin only)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Signal broadcast
 *       403:
 *         description: Admin role required
 */
signalRouter.post('/signal/up', requireAuth, requireRole('ADMIN'), signalLimiter, signalUpHandler);

/**
 * @openapi
 * /signal/down:
 *   post:
 *     summary: Broadcast a "down" signal to all connected users (admin only)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Signal broadcast
 *       403:
 *         description: Admin role required
 */
signalRouter.post('/signal/down', requireAuth, requireRole('ADMIN'), signalLimiter, signalDownHandler);
