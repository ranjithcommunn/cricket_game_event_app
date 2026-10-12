import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { getSettingsHandler, updateSettingsHandler } from './settings.controller';

export const settingsRouter = Router();

/**
 * @openapi
 * /settings:
 *   get:
 *     summary: Get the authenticated user's settings (creates defaults if none exist)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Current settings
 *   put:
 *     summary: Update the authenticated user's settings
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [defaultStake, direction, game]
 *             properties:
 *               defaultStake: { type: number }
 *               direction: { type: string, enum: [up, down] }
 *               game: { type: string, enum: [ball] }
 *               selectorKeys:
 *                 type: object
 *                 additionalProperties: { type: string }
 *     responses:
 *       200:
 *         description: Updated settings
 *       400:
 *         description: Validation failed
 */
settingsRouter.get('/settings', requireAuth, getSettingsHandler);
settingsRouter.put('/settings', requireAuth, updateSettingsHandler);
