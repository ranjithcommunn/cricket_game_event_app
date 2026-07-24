import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { reportBet, getBetStats } from './bet.service';

const reportBetSchema = z.object({
  stake: z.number().positive(),
  direction: z.enum(['up', 'down']),
});

export const reportBetHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { stake, direction } = reportBetSchema.parse(req.body);
    await reportBet(req.user!.userId, stake, direction);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const getBetStatsHandler = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const stats = await getBetStats();
    res.json({ success: true, stats });
  } catch (err) {
    next(err);
  }
};
