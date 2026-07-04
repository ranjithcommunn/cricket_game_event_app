import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { UserModel, UserRole } from '../users/user.model';
import { AppError } from '../utils/AppError';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from './jwt';
import { logActivity } from '../logs/activityLog.service';

const REFRESH_HASH_ROUNDS = 10;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

const issueTokenPair = async (userId: string, role: UserRole): Promise<TokenPair> => {
  const accessToken = signAccessToken(userId, role);
  const refreshToken = signRefreshToken(userId);
  const refreshTokenHash = await bcrypt.hash(refreshToken, REFRESH_HASH_ROUNDS);
  const activeSessionId = crypto.randomUUID();

  await UserModel.findByIdAndUpdate(userId, { refreshTokenHash, activeSessionId });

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

  // Block login if this account is already active on another device (users only).
  if (user.role === 'USER' && user.activeSessionId) {
    throw new AppError('Already logged in on another device. Please log out first.', 409);
  }

  const tokens = await issueTokenPair(user._id.toString(), user.role);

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
  await UserModel.findByIdAndUpdate(userId, {
    activeSessionId: null,
    refreshTokenHash: null,
  });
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
    // Clear session so user can re-login if their refresh token expired naturally.
    if (user) await UserModel.findByIdAndUpdate(user._id, { activeSessionId: null });
    throw new AppError('Invalid or expired refresh token', 401);
  }

  const matchesStored = await bcrypt.compare(refreshToken, user.refreshTokenHash);
  if (!matchesStored) {
    // Token reuse / stale token — revoke everything to force a fresh login.
    await UserModel.findByIdAndUpdate(user._id, { refreshTokenHash: null, activeSessionId: null });
    throw new AppError('Refresh token has been invalidated, please log in again', 401);
  }

  return issueTokenPair(user._id.toString(), user.role);
};
