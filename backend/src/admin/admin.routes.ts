import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import {
  clearActivityLogsHandler,
  clearSignalLogsHandler,
  createUserHandler,
  forceLogoutUserHandler,
  getLogsHandler,
  listUsersHandler,
  setUserPasswordHandler,
  setUserStatusHandler,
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
 * /admin/users:
 *   post:
 *     summary: Create a new Admin or User account (super admin only)
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, username, password, role]
 *             properties:
 *               name: { type: string }
 *               username: { type: string }
 *               password: { type: string }
 *               role: { type: string, enum: [ADMIN, USER] }
 *     responses:
 *       201:
 *         description: User created
 *       409:
 *         description: Username already taken
 */
adminRouter.post('/admin/users', requireAuth, requireRole('SUPER_ADMIN'), createUserHandler);

/**
 * @openapi
 * /admin/users/{id}/status:
 *   patch:
 *     summary: Activate or deactivate an Admin/User account (super admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status: { type: string, enum: [active, inactive] }
 *     responses:
 *       200:
 *         description: Status updated
 *       403:
 *         description: Cannot change a Super Admin account
 *       404:
 *         description: Not found
 */
adminRouter.patch('/admin/users/:id/status', requireAuth, requireRole('SUPER_ADMIN'), setUserStatusHandler);

/**
 * @openapi
 * /admin/users/{id}/password:
 *   patch:
 *     summary: Change an Admin/User account's password (super admin only)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [password]
 *             properties:
 *               password: { type: string }
 *     responses:
 *       200:
 *         description: Password updated
 *       403:
 *         description: Cannot change a Super Admin account
 *       404:
 *         description: Not found
 */
adminRouter.patch('/admin/users/:id/password', requireAuth, requireRole('SUPER_ADMIN'), setUserPasswordHandler);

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

adminRouter.post('/admin/users/:id/force-logout', requireAuth, requireRole('SUPER_ADMIN'), forceLogoutUserHandler);
