import { Schema, model, Document, Types } from 'mongoose';

export type ActivityAction = 'LOGIN' | 'SETTINGS_UPDATED' | 'URL_ADDED' | 'URL_UPDATED' | 'URL_DELETED';

export interface IActivityLog extends Document {
  userId: Types.ObjectId;
  action: ActivityAction;
  meta: Record<string, unknown>;
  timestamp: Date;
}

const activityLogSchema = new Schema<IActivityLog>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  action: {
    type: String,
    enum: ['LOGIN', 'SETTINGS_UPDATED', 'URL_ADDED', 'URL_UPDATED', 'URL_DELETED'],
    required: true,
  },
  meta: { type: Schema.Types.Mixed, default: {} },
  timestamp: { type: Date, default: Date.now },
});

export const ActivityLogModel = model<IActivityLog>('ActivityLog', activityLogSchema);
