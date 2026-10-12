import bcrypt from 'bcryptjs';
import { UserModel, UserRole } from '../users/user.model';
import { AppError } from '../utils/AppError';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from './jwt';
import { logActivity } from '../logs/activityLog.service';
import { getIO } from '../socket/ioInstance';
import { getSocketIds } from '../socket/onlineUsers';

const REFRESH_HASH_ROUNDS = 10;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

const issueTokenPair = async (userId: string, role: UserRole): Promise<TokenPair> => {
  const accessToken = signAccessToken(userId, role);
  const refreshToken = signRefreshToken(userId);
  const refreshTokenHash = await bcrypt.hash(refreshToken, REFRESH_HASH_ROUNDS);

  await UserModel.findByIdAndUpdate(userId, { refreshTokenHash });

  return { accessToken, refreshToken };
};

export const login = async (username: string, password: string) => {
  const user = await UserModel.findOne({ username });
  if (!user || user.status !== 'active') {
    throw new AppError('Invalid credentials', 401);
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new AppError('Invalid credentials', 401);
  }

  // Single-device enforcement only for ADMIN — regular users can have both
  // mobile and Chrome extension connected simultaneously without kicking each
  // other (which caused a rapid connect/disconnect loop for USER accounts).
  const socketIdsToKick = user.role === 'ADMIN' ? getSocketIds(user._id.toString()) : [];

  // Invalidate old refresh token so the kicked device can't silently re-auth.
  await UserModel.findByIdAndUpdate(user._id, { refreshTokenHash: null });

  const tokens = await issueTokenPair(user._id.toString(), user.role);

  if (socketIdsToKick.length > 0) {
    setTimeout(() => {
      try {
        const io = getIO();
        for (const socketId of socketIdsToKick) {
          io.to(socketId).emit('force_logout');
        }
      } catch {}
    }, 2000);
  }

  logActivity(user._id.toString(), 'LOGIN').catch((err) => console.error('Failed to log activity:', err));

  return {
    tokens,
    user: {
      id: user._id.toString(),
      name: user.name,
      username: user.username,
      role: user.role,
    },
  };
};

export const logout = async (userId: string): Promise<void> => {
  await UserModel.findByIdAndUpdate(userId, { refreshTokenHash: null });
};

export const refresh = async (refreshToken: string): Promise<TokenPair> => {
  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError('Invalid or expired refresh token', 401);
  }

  const user = await UserModel.findById(decoded.sub);
  if (!user || !user.refreshTokenHash || user.status !== 'active') {
    throw new AppError('Invalid or expired refresh token', 401);
  }

  const matchesStored = await bcrypt.compare(refreshToken, user.refreshTokenHash);
  if (!matchesStored) {
    await UserModel.findByIdAndUpdate(user._id, { refreshTokenHash: null });
    throw new AppError('Refresh token has been invalidated, please log in again', 401);
  }

  return issueTokenPair(user._id.toString(), user.role);
};
