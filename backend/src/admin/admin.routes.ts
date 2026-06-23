import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import {
  clearActivityLogsHandler,
  clearSignalLogsHandler,
  getLogsHandler,
  listUsersHandler,
} from './admin.controller';

export const adminRouter = Router();

/**
 * @openapi
 * /admin/users:
 *   get:
 *     summary: List all users with live online status (super admin only)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User list
 *       403:
 *         description: Super admin role required
 */
adminRouter.get('/admin/users', requireAuth, requireRole('SUPER_ADMIN'), listUsersHandler);

/**
 * @openapi
 * /admin/logs:
 *   get:
 *     summary: Recent activity feed (logins, settings changes, URL changes, signal broadcasts)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Recent logs
 *       403:
 *         description: Super admin role required
 */
adminRouter.get('/admin/logs', requireAuth, requireRole('SUPER_ADMIN'), getLogsHandler);

/**
 * @openapi
 * /admin/logs/activity:
 *   delete:
 *     summary: Clear all general activity logs (logins, settings/URL changes) (super admin only)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Activity logs cleared
 *       403:
 *         description: Super admin role required
 */
adminRouter.delete('/admin/logs/activity', requireAuth, requireRole('SUPER_ADMIN'), clearActivityLogsHandler);

/**
 * @openapi
 * /admin/logs/signals:
 *   delete:
 *     summary: Clear all signal broadcast logs (Up/Down history) (super admin only)
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Signal logs cleared
 *       403:
 *         description: Super admin role required
 */
adminRouter.delete('/admin/logs/signals', requireAuth, requireRole('SUPER_ADMIN'), clearSignalLogsHandler);
