import { Schema, model, Document, Types } from 'mongoose';

export type BetResult = 'win' | 'loss' | 'pending';

export interface IBetLog extends Document {
  userId: Types.ObjectId;
  stake: number;
  direction: 'up' | 'down';
  result: BetResult;
  timestamp: Date;
}

const betLogSchema = new Schema<IBetLog>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  stake: { type: Number, required: true },
  direction: { type: String, enum: ['up', 'down'], required: true },
  result: { type: String, enum: ['win', 'loss', 'pending'], default: 'pending' },
  timestamp: { type: Date, default: Date.now },
});

export const BetLogModel = model<IBetLog>('BetLog', betLogSchema);
