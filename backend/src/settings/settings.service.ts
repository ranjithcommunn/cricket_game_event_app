import { UserSettingsModel } from './settings.model';
import { UpdateSettingsInput } from './settings.validation';
import { logActivity } from '../logs/activityLog.service';

const DEFAULT_SETTINGS = {
  defaultStake: 0,
  direction: 'up' as const,
  game: 'ball' as const,
  selectorKeys: {},
};

export const getSettings = async (userId: string) => {
  const existing = await UserSettingsModel.findOne({ userId });
  if (existing) return existing;

  return UserSettingsModel.create({ userId, ...DEFAULT_SETTINGS });
};

export const updateSettings = async (userId: string, input: UpdateSettingsInput) => {
  const updated = await UserSettingsModel.findOneAndUpdate(
    { userId },
    { ...input, userId, updatedAt: new Date() },
    { upsert: true, new: true }
  );

  logActivity(userId, 'SETTINGS_UPDATED', { direction: input.direction, defaultStake: input.defaultStake }).catch(
    (err) => console.error('Failed to log activity:', err)
  );

  return updated;
};
