import { NextFunction, Request, Response } from 'express';
import {
  clearActivityLogs,
  clearSignalLogs,
  createUser,
  forceLogoutUser,
  getRecentLogs,
  listUsersWithStatus,
  setUserPassword,
  setUserStatus,
} from './admin.service';
import {
  createUserSchema,
  setUserPasswordSchema,
  setUserStatusSchema,
  userIdParamSchema,
} from './admin.validation';

export const listUsersHandler = async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await listUsersWithStatus();
    res.json({ success: true, users });
  } catch (err) {
    next(err);
  }
};

export const createUserHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = createUserSchema.parse(req.body);
    const user = await createUser(input);
    res.status(201).json({ success: true, user });
  } catch (err) {
    next(err);
  }
};

export const setUserStatusHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = userIdParamSchema.parse(req.params);
    const input = setUserStatusSchema.parse(req.body);
    const user = await setUserStatus(id, input);
    res.json({ success: true, user });
  } catch (err) {
    next(err);
  }
};

export const setUserPasswordHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = userIdParamSchema.parse(req.params);
    const input = setUserPasswordSchema.parse(req.body);
    await setUserPassword(id, input);
    res.json({ success: true, message: 'Password updated' });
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

export const forceLogoutUserHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = userIdParamSchema.parse(req.params);
    await forceLogoutUser(id);
    res.json({ success: true, message: 'User logged out from all devices' });
  } catch (err) {
    next(err);
  }
};
