import { BetLogModel } from './bet.model';
import { UserSettingsModel } from '../settings/settings.model';
import { UserModel } from '../users/user.model';

export const reportBet = async (userId: string, stake: number, direction: 'up' | 'down') => {
  await BetLogModel.create({ userId, stake, direction });
};

export interface UserBetStat {
  userId: string;
  username: string;
  name: string;
  defaultStake: number;
  totalBets: number;
  upBets: number;
  downBets: number;
  totalStaked: number;
  lastBet: Date | null;
}

export const getBetStats = async (): Promise<UserBetStat[]> => {
  const users = await UserModel.find({ role: 'USER', status: 'active' }).select('_id username name');

  const stats = await Promise.all(
    users.map(async (user) => {
      const [settings, agg] = await Promise.all([
        UserSettingsModel.findOne({ userId: user._id }).select('defaultStake'),
        BetLogModel.aggregate([
          { $match: { userId: user._id } },
          {
            $group: {
              _id: null,
              totalBets: { $sum: 1 },
              upBets: { $sum: { $cond: [{ $eq: ['$direction', 'up'] }, 1, 0] } },
              downBets: { $sum: { $cond: [{ $eq: ['$direction', 'down'] }, 1, 0] } },
              totalStaked: { $sum: '$stake' },
              lastBet: { $max: '$timestamp' },
            },
          },
        ]),
      ]);

      const result = agg[0];
      return {
        userId: user._id.toString(),
        username: user.username,
        name: user.name,
        defaultStake: settings?.defaultStake ?? 0,
        totalBets: result?.totalBets ?? 0,
        upBets: result?.upBets ?? 0,
        downBets: result?.downBets ?? 0,
        totalStaked: result?.totalStaked ?? 0,
        lastBet: result?.lastBet ?? null,
      };
    })
  );

  return stats.sort((a, b) => b.totalStaked - a.totalStaked);
};
