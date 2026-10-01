import { Request, Response, NextFunction } from 'express';
import { UserModel } from '../users/user.model';
import { SavedUrlModel } from '../urls/url.model';
import { isOnline } from '../socket/onlineUsers';

export const getDashboardHandler = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    // Only USER-role accounts that are currently online
    const allUsers = await UserModel.find({ role: 'USER' }).select('-passwordHash -refreshTokenHash');
    const onlineUsers = allUsers.filter((u) => isOnline(u._id.toString()));

    if (!onlineUsers.length) {
      res.json({ users: [], totalOnline: 0 });
      return;
    }

    const onlineIds = onlineUsers.map((u) => u._id.toString());
    const urlCountByUser = await SavedUrlModel.aggregate<{ _id: string; count: number }>([
      { $match: { userId: { $in: onlineUsers.map((u) => u._id) } } },
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]);
    const countMap = new Map(urlCountByUser.map((r) => [r._id.toString(), r.count]));

    const users = onlineUsers.map((u) => {
      const uid = u._id.toString();
      return {
        id: uid,
        name: u.name,
        username: u.username,
        siteCount: countMap.get(uid) ?? 0,
        activeSiteUrls: u.activeSiteUrls ?? [],
      };
    });

    res.json({ users, totalOnline: onlineIds.length });
  } catch (err) {
    next(err);
  }
};
