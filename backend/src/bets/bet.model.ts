import { Schema, model, Document, Types } from 'mongoose';

export interface IBetLog extends Document {
  userId: Types.ObjectId;
  stake: number;
  direction: 'up' | 'down';
  timestamp: Date;
}

const betLogSchema = new Schema<IBetLog>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  stake: { type: Number, required: true },
  direction: { type: String, enum: ['up', 'down'], required: true },
  timestamp: { type: Date, default: Date.now },
});

export const BetLogModel = model<IBetLog>('BetLog', betLogSchema);
