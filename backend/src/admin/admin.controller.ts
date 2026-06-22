import { NextFunction, Request, Response } from 'express';
import { getRecentLogs, listUsersWithStatus } from './admin.service';

export const listUsersHandler = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await listUsersWithStatus();
    res.json({ success: true, users });
  } catch (err) {
    next(err);
  }
};

export const getLogsHandler = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const logs = await getRecentLogs();
    res.json({ success: true, logs });
  } catch (err) {
    next(err);
  }
};
