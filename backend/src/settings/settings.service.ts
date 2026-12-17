import { UserSettingsModel } from './settings.model';
import { UpdateSettingsInput } from './settings.validation';
import { logActivity } from '../logs/activityLog.service';
import { DEFAULT_SELECTOR_KEYS } from '../config/types';

const DEFAULT_SETTINGS = {
  defaultStake: 0,
  direction: 'up' as const,
  game: 'ball' as const,
  // A new user starts with the known key for each Type rather than empty
  // boxes. The Selector Key is a developer constant, not something a user
  // can be expected to know, and a blank one silently skips every bet.
  selectorKeys: { ...DEFAULT_SELECTOR_KEYS },
};

export const getSettings = async (userId: string) => {
  const existing = await UserSettingsModel.findOne({ userId });
  if (existing) {
    // Older documents created before selectorKeys existed on the schema
    // never got backfilled (Mongoose defaults only apply at creation time),
    // so normalize here rather than ever returning it as undefined.
    if (!existing.selectorKeys) {
      existing.selectorKeys = {};
      await existing.save();
    }
    return existing;
  }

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
