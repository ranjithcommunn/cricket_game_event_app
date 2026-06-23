import { SavedUrlModel } from './url.model';
import { CreateUrlInput } from './url.validation';
import { AppError } from '../utils/AppError';
import { logActivity } from '../logs/activityLog.service';

export const createUrl = async (userId: string, input: CreateUrlInput) => {
  const created = await SavedUrlModel.create({ userId, ...input });

  logActivity(userId, 'URL_ADDED', { type: input.type, url: input.url }).catch((err) =>
    console.error('Failed to log activity:', err)
  );

  return created;
};

export const listUrls = async (userId: string) => {
  return SavedUrlModel.find({ userId }).sort({ createdAt: 1 });
};

export const updateUrl = async (userId: string, id: string, input: CreateUrlInput) => {
  const updated = await SavedUrlModel.findOneAndUpdate(
    { _id: id, userId },
    { type: input.type, url: input.url },
    { new: true }
  );
  if (!updated) {
    throw new AppError('URL not found', 404);
  }

  logActivity(userId, 'URL_UPDATED', { type: input.type, url: input.url }).catch((err) =>
    console.error('Failed to log activity:', err)
  );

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
