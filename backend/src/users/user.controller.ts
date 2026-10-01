import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { UserModel } from './user.model';
import { AppError } from '../utils/AppError';

const activeSiteSchema = z.object({
  url: z.string().url(),
  active: z.boolean(),
});

const activeSitesBulkSchema = z.object({
  urls: z.array(z.string().url()),
});

// Toggle a single site on/off
export const setActiveSiteHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = activeSiteSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError('Invalid request body', 400));
      return;
    }
    const { url, active } = parsed.data;
    const update = active
      ? { $addToSet: { activeSiteUrls: url } }
      : { $pull: { activeSiteUrls: url } };
    await UserModel.findByIdAndUpdate(req.user!.sub, update);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

// Replace the full active-sites list (called on popup open to sync current state)
export const syncActiveSitesHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsed = activeSitesBulkSchema.safeParse(req.body);
    if (!parsed.success) {
      next(new AppError('Invalid request body', 400));
      return;
    }
    await UserModel.findByIdAndUpdate(req.user!.sub, { activeSiteUrls: parsed.data.urls });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
};

export const getProfileHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await UserModel.findById(req.user!.sub).select('-passwordHash -refreshTokenHash');
    if (!user) {
      next(new AppError('User not found', 404));
      return;
    }
    res.json({
      success: true,
      user: {
        id: user._id.toString(),
        name: user.name,
        username: user.username,
        role: user.role,
        status: user.status,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
};
