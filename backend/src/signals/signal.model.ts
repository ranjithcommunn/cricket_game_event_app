import { Schema, model, Document, Types } from 'mongoose';

export type Signal = 'up' | 'down';

export type SignalResult = 'win' | 'loss' | 'pending';

export interface ISignalLog extends Document {
  signal: Signal;
  adminId: Types.ObjectId;
  result: SignalResult;
  timestamp: Date;
}

const signalLogSchema = new Schema<ISignalLog>({
  signal: { type: String, enum: ['up', 'down'], required: true },
  adminId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  result: { type: String, enum: ['win', 'loss', 'pending'], default: 'pending' },
  timestamp: { type: Date, default: Date.now },
});

export const SignalLogModel = model<ISignalLog>('SignalLog', signalLogSchema);
