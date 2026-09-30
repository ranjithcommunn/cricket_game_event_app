import bcrypt from 'bcryptjs';
import { UserModel } from '../users/user.model';
import { ActivityLogModel } from '../logs/activityLog.model';
import { SignalLogModel } from '../signals/signal.model';
import { isOnline, getSocketIds } from '../socket/onlineUsers';
import { getIO } from '../socket/ioInstance';
import { AppError } from '../utils/AppError';
import { CreateUserInput, SetUserPasswordInput, SetUserStatusInput } from './admin.validation';

const LOG_LIMIT = 100;
const PASSWORD_HASH_ROUNDS = 10;

export const createUser = async (input: CreateUserInput) => {
  const existing = await UserModel.findOne({ username: input.username });
  if (existing) {
    throw new AppError('Username already taken', 409);
  }

  const passwordHash = await bcrypt.hash(input.password, PASSWORD_HASH_ROUNDS);
  const user = await UserModel.create({
    name: input.name,
    username: input.username,
    passwordHash,
    role: input.role,
    status: 'active',
  });

  return {
    id: user._id.toString(),
    name: user.name,
    username: user.username,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    isOnline: false,
  };
};

export const setUserStatus = async (userId: string, input: SetUserStatusInput) => {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }
  if (user.role === 'SUPER_ADMIN') {
    throw new AppError('Cannot change status of a Super Admin account', 403);
  }

  user.status = input.status;
  if (input.status === 'inactive') {
    // Force any existing session to require a fresh login.
    user.refreshTokenHash = null;
  }
  await user.save();

  return {
    id: user._id.toString(),
    name: user.name,
    username: user.username,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    isOnline: isOnline(user._id.toString()),
  };
};

export const setUserPassword = async (userId: string, input: SetUserPasswordInput): Promise<void> => {
  const user = await UserModel.findById(userId);
  if (!user) {
    throw new AppError('User not found', 404);
  }
  if (user.role === 'SUPER_ADMIN') {
    throw new AppError('Cannot change the password of a Super Admin account', 403);
  }

  user.passwordHash = await bcrypt.hash(input.password, PASSWORD_HASH_ROUNDS);
  // Force any existing session to require a fresh login with the new password.
  user.refreshTokenHash = null;
  await user.save();
};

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
  id?: string;
  type: 'ACTIVITY' | 'SIGNAL';
  action: string;
  username: string;
  userRole?: string;
  meta: Record<string, unknown>;
  result?: 'win' | 'loss' | 'pending';
  timestamp: Date;
}

export const getRecentLogs = async (): Promise<UnifiedLogEntry[]> => {
  const [activityLogs, signalLogs] = await Promise.all([
    ActivityLogModel.find().sort({ timestamp: -1 }).limit(LOG_LIMIT).populate('userId', 'username role'),
    SignalLogModel.find().sort({ timestamp: -1 }).limit(LOG_LIMIT).populate('adminId', 'username'),
  ]);

  const fromActivity: UnifiedLogEntry[] = activityLogs.map((log) => {
    const user = log.userId as unknown as { username?: string; role?: string } | null;
    return {
      type: 'ACTIVITY',
      action: log.action,
      username: user?.username ?? 'unknown',
      userRole: user?.role,
      meta: log.meta,
      timestamp: log.timestamp,
    };
  });

  const fromSignals: UnifiedLogEntry[] = signalLogs.map((log) => ({
    id: log._id.toString(),
    type: 'SIGNAL',
    action: `SIGNAL_${log.signal.toUpperCase()}`,
    username: (log.adminId as unknown as { username?: string })?.username ?? 'unknown',
    meta: { signal: log.signal },
    result: log.result,
    timestamp: log.timestamp,
  }));

  return [...fromActivity, ...fromSignals]
    .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
    .slice(0, LOG_LIMIT);
};

export const forceLogoutUser = async (userId: string): Promise<void> => {
  const user = await UserModel.findById(userId);
  if (!user) throw new AppError('User not found', 404);
  if (user.role === 'SUPER_ADMIN') throw new AppError('Cannot force-logout a Super Admin', 403);

  // Invalidate refresh token so they cannot silently re-auth
  await UserModel.findByIdAndUpdate(userId, { refreshTokenHash: null });

  // Kick all active sockets immediately
  const socketIds = getSocketIds(userId);
  if (socketIds.length > 0) {
    const io = getIO();
    for (const socketId of socketIds) {
      io.to(socketId).emit('force_logout');
    }
  }
};

export const clearActivityLogs = async (): Promise<void> => {
  await ActivityLogModel.deleteMany({});
};

export const clearSignalLogs = async (): Promise<void> => {
  await SignalLogModel.deleteMany({});
};
