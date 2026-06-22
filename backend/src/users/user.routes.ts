import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { getProfileHandler } from './user.controller';

export const userRouter = Router();

/**
 * @openapi
 * /profile:
 *   get:
 *     summary: Get the authenticated user's profile
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Current user profile
 *       401:
 *         description: Not authenticated
 */
userRouter.get('/profile', requireAuth, getProfileHandler);
