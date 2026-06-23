import { NextFunction, Request, Response } from 'express';
import { clearActivityLogs, clearSignalLogs, getRecentLogs, listUsersWithStatus } from './admin.service';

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

export const clearActivityLogsHandler = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await clearActivityLogs();
    res.json({ success: true, message: 'Activity logs cleared' });
  } catch (err) {
    next(err);
  }
};

export const clearSignalLogsHandler = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    await clearSignalLogs();
    res.json({ success: true, message: 'Signal logs cleared' });
  } catch (err) {
    next(err);
  }
};
