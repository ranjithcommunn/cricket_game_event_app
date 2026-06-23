import { UserModel } from '../users/user.model';
import { ActivityLogModel } from '../logs/activityLog.model';
import { SignalLogModel } from '../signals/signal.model';
import { isOnline } from '../socket/onlineUsers';

const LOG_LIMIT = 100;

export const listUsersWithStatus = async () => {
  const users = await UserModel.find().select('-passwordHash -refreshTokenHash').sort({ createdAt: -1 });

  return users.map((user) => ({
    id: user._id.toString(),
    name: user.name,
    username: user.username,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    isOnline: isOnline(user._id.toString()),
  }));
};

interface UnifiedLogEntry {
  type: 'ACTIVITY' | 'SIGNAL';
  action: string;
  username: string;
  meta: Record<string, unknown>;
  timestamp: Date;
}

export const getRecentLogs = async (): Promise<UnifiedLogEntry[]> => {
  const [activityLogs, signalLogs] = await Promise.all([
    ActivityLogModel.find().sort({ timestamp: -1 }).limit(LOG_LIMIT).populate('userId', 'username'),
    SignalLogModel.find().sort({ timestamp: -1 }).limit(LOG_LIMIT).populate('adminId', 'username'),
  ]);

  const fromActivity: UnifiedLogEntry[] = activityLogs.map((log) => ({
    type: 'ACTIVITY',
    action: log.action,
    username: (log.userId as unknown as { username?: string })?.username ?? 'unknown',
    meta: log.meta,
    timestamp: log.timestamp,
  }));

  const fromSignals: UnifiedLogEntry[] = signalLogs.map((log) => ({
    type: 'SIGNAL',
    action: `SIGNAL_${log.signal.toUpperCase()}`,
    username: (log.adminId as unknown as { username?: string })?.username ?? 'unknown',
    meta: { signal: log.signal },
    timestamp: log.timestamp,
  }));

  return [...fromActivity, ...fromSignals]
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
    .slice(0, LOG_LIMIT);
};

export const clearActivityLogs = async (): Promise<void> => {
  await ActivityLogModel.deleteMany({});
};

export const clearSignalLogs = async (): Promise<void> => {
  await SignalLogModel.deleteMany({});
};
