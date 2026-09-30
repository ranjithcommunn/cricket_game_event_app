import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { createUrlHandler, deleteUrlHandler, listUrlsHandler, patchUrlPrefsHandler, updateUrlHandler } from './url.controller';

export const urlRouter = Router();

/**
 * @openapi
 * /urls:
 *   get:
 *     summary: List saved URLs for the authenticated user
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of saved URLs
 *   post:
 *     summary: Save a new URL under a Type
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [type, url]
 *             properties:
 *               type: { type: string }
 *               url: { type: string }
 *     responses:
 *       201:
 *         description: URL saved
 *       400:
 *         description: Validation failed
 */
urlRouter.get('/urls', requireAuth, listUrlsHandler);
urlRouter.post('/urls', requireAuth, createUrlHandler);

/**
 * @openapi
 * /urls/{id}:
 *   put:
 *     summary: Update a saved URL (must belong to the authenticated user)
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
 *             required: [type, url]
 *             properties:
 *               type: { type: string }
 *               url: { type: string }
 *     responses:
 *       200:
 *         description: URL updated
 *       404:
 *         description: Not found
 *   delete:
 *     summary: Delete a saved URL (must belong to the authenticated user)
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: URL deleted
 *       404:
 *         description: Not found
 */
urlRouter.put('/urls/:id', requireAuth, updateUrlHandler);
urlRouter.patch('/urls/:id/prefs', requireAuth, patchUrlPrefsHandler);
urlRouter.delete('/urls/:id', requireAuth, deleteUrlHandler);
