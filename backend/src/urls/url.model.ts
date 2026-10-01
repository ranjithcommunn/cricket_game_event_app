import { Schema, model, Document, Types } from 'mongoose';
import { TypeKey, TYPE_KEYS } from '../config/types';

export interface ISavedUrl extends Document {
  userId: Types.ObjectId;
  type: TypeKey;
  url: string;
  stake: number;
  copyEnabled: boolean;
  createdAt: Date;
}

const savedUrlSchema = new Schema<ISavedUrl>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: TYPE_KEYS, required: true },
  url: { type: String, required: true },
  stake: { type: Number, default: 0 },
  copyEnabled: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});

// A user should never have the same URL saved twice — enforced here as the
// source of truth (catches concurrent double-submits a service-layer
// pre-check alone can't), with url.service.ts doing the friendly pre-check
// for the common case.
savedUrlSchema.index({ userId: 1, url: 1 }, { unique: true });

export const SavedUrlModel = model<ISavedUrl>('SavedUrl', savedUrlSchema);
