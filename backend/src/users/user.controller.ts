import { NextFunction, Request, Response } from 'express';
import { UserModel } from './user.model';
import { AppError } from '../utils/AppError';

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
