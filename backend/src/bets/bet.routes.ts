import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth';
import { reportBetHandler, getBetStatsHandler } from './bet.controller';

export const betRouter = Router();

betRouter.post('/bets/report', requireAuth, reportBetHandler);
betRouter.get('/admin/bet-stats', requireAuth, requireRole('SUPER_ADMIN'), getBetStatsHandler);
