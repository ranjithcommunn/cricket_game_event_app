import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { reportBet, getBetStats, markSignalResult } from './bet.service';

const reportBetSchema = z.object({
  stake: z.number().positive(),
  direction: z.enum(['up', 'down']),
});

export const reportBetHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { stake, direction } = reportBetSchema.parse(req.body);
    await reportBet(req.user!.sub, stake, direction);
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

const signalResultSchema = z.object({
  result: z.enum(['win', 'loss']),
});

export const markSignalResultHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { result } = signalResultSchema.parse(req.body);
    await markSignalResult(id, result);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
