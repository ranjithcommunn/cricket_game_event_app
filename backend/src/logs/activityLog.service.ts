import { ActivityLogModel, ActivityAction } from './activityLog.model';

export const logActivity = async (
  userId: string,
  action: ActivityAction,
  meta: Record<string, unknown> = {}
): Promise<void> => {
  await ActivityLogModel.create({ userId, action, meta });
};
