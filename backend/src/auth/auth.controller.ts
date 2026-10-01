import { NextFunction, Request, Response } from 'express';
import { loginSchema, refreshSchema } from './auth.validation';
import { login, logout, refresh } from './auth.service';

export const loginHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username, password } = loginSchema.parse(req.body);
    const result = await login(username, password);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
};

export const refreshHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    const tokens = await refresh(refreshToken);
    res.json({ success: true, tokens });
  } catch (err) {
    next(err);
  }
};

export const logoutHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user!.sub;
    await logout(userId);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};
