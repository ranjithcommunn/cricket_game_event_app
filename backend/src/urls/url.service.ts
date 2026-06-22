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

export const deleteUrl = async (userId: string, id: string): Promise<void> => {
  const deleted = await SavedUrlModel.findOneAndDelete({ _id: id, userId });
  if (!deleted) {
    throw new AppError('URL not found', 404);
  }

  logActivity(userId, 'URL_DELETED', { type: deleted.type, url: deleted.url }).catch((err) =>
    console.error('Failed to log activity:', err)
  );
};
