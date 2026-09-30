import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import { getDashboardHandler } from './manager.controller';

export const managerRouter = Router();

managerRouter.get('/manager/dashboard', requireAuth, requireRole('MANAGER', 'SUPER_ADMIN'), getDashboardHandler);
