import { SavedUrlModel } from './url.model';
import { CreateUrlInput } from './url.validation';
import { AppError } from '../utils/AppError';
import { logActivity } from '../logs/activityLog.service';

// Mongo's duplicate-key error code — thrown if the unique (userId, url)
// index on SavedUrl rejects a concurrent double-submit that slipped past
// a service function's own pre-check.
const MONGO_DUPLICATE_KEY_CODE = 11000;

export const createUrl = async (userId: string, input: CreateUrlInput) => {
  const existing = await SavedUrlModel.findOne({ userId, url: input.url });
  if (existing) {
    throw new AppError('This URL has already been added', 409);
  }

  let created;
  try {
    created = await SavedUrlModel.create({ userId, ...input });
  } catch (err: any) {
    if (err?.code === MONGO_DUPLICATE_KEY_CODE) {
      throw new AppError('This URL has already been added', 409);
    }
    throw err;
  }

  logActivity(userId, 'URL_ADDED', { type: input.type, url: input.url }).catch((err) =>
    console.error('Failed to log activity:', err)
  );

  return created;
};

export const listUrls = async (userId: string) => {
  return SavedUrlModel.find({ userId }).sort({ createdAt: 1 });
};

export const updateUrl = async (userId: string, id: string, input: CreateUrlInput) => {
  const existing = await SavedUrlModel.findOne({ userId, url: input.url, _id: { $ne: id } });
  if (existing) {
    throw new AppError('This URL has already been added', 409);
  }

  let updated;
  try {
    updated = await SavedUrlModel.findOneAndUpdate(
      { _id: id, userId },
      { type: input.type, url: input.url },
      { new: true }
    );
  } catch (err: any) {
    if (err?.code === MONGO_DUPLICATE_KEY_CODE) {
      throw new AppError('This URL has already been added', 409);
    }
    throw err;
  }
  if (!updated) {
    throw new AppError('URL not found', 404);
  }

  logActivity(userId, 'URL_UPDATED', { type: input.type, url: input.url }).catch((err) =>
    console.error('Failed to log activity:', err)
  );

  return updated;
};

export const updateUrlPrefs = async (
  userId: string,
  id: string,
  prefs: { stake?: number; copyEnabled?: boolean }
) => {
  const updated = await SavedUrlModel.findOneAndUpdate(
    { _id: id, userId },
    { $set: prefs },
    { new: true }
  );
  if (!updated) throw new AppError('URL not found', 404);
  return updated;
};

export const deleteUrl = async (userId: string, id: string): Promise<void> => {
  const deleted = await SavedUrlModel.findOneAndDelete({ _id: id, userId });
  if (!deleted) {
    throw new AppError('URL not found', 404);
  }

  logActivity(userId, 'URL_DELETED', { type: deleted.type, url: deleted.url }).catch((err) =>
    console.error('Failed to log activity:', err)
  );
};
