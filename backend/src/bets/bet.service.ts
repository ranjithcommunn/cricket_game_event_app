import { BetLogModel, BetResult } from './bet.model';
import { SignalLogModel } from '../signals/signal.model';
import { UserSettingsModel } from '../settings/settings.model';
import { UserModel } from '../users/user.model';
import { AppError } from '../utils/AppError';

export const reportBet = async (userId: string, stake: number, direction: 'up' | 'down') => {
  await BetLogModel.create({ userId, stake, direction, result: 'pending' });
};

export const markSignalResult = async (signalId: string, result: 'win' | 'loss'): Promise<void> => {
  const signal = await SignalLogModel.findById(signalId);
  if (!signal) throw new AppError('Signal not found', 404);

  signal.result = result;
  await signal.save();

  // Update all bets placed within 2 minutes of this signal with matching direction
  const windowMs = 2 * 60 * 1000;
  const from = new Date(signal.timestamp.getTime() - windowMs);
  const to = new Date(signal.timestamp.getTime() + windowMs);

  await BetLogModel.updateMany(
    { direction: signal.signal, timestamp: { $gte: from, $lte: to }, result: 'pending' },
    { $set: { result } }
  );
};

export interface UserBetStat {
  userId: string;
  username: string;
  name: string;
  defaultStake: number;
  totalBets: number;
  upBets: number;
  downBets: number;
  wins: number;
  losses: number;
  pending: number;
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
              wins: { $sum: { $cond: [{ $eq: ['$result', 'win'] }, 1, 0] } },
              losses: { $sum: { $cond: [{ $eq: ['$result', 'loss'] }, 1, 0] } },
              pending: { $sum: { $cond: [{ $eq: ['$result', 'pending'] }, 1, 0] } },
              totalStaked: { $sum: '$stake' },
              lastBet: { $max: '$timestamp' },
            },
          },
        ]),
      ]);

      const r = agg[0];
      return {
        userId: user._id.toString(),
        username: user.username,
        name: user.name,
        defaultStake: settings?.defaultStake ?? 0,
        totalBets: r?.totalBets ?? 0,
        upBets: r?.upBets ?? 0,
        downBets: r?.downBets ?? 0,
        wins: r?.wins ?? 0,
        losses: r?.losses ?? 0,
        pending: r?.pending ?? 0,
        totalStaked: r?.totalStaked ?? 0,
        lastBet: r?.lastBet ?? null,
      };
    })
  );

  return stats.sort((a, b) => b.totalStaked - a.totalStaked);
};
