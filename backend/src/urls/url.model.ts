import { Schema, model, Document, Types } from 'mongoose';
import { TypeKey, TYPE_KEYS } from '../config/types';

export interface ISavedUrl extends Document {
  userId: Types.ObjectId;
  type: TypeKey;
  url: string;
  createdAt: Date;
}

const savedUrlSchema = new Schema<ISavedUrl>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type: { type: String, enum: TYPE_KEYS, required: true },
  url: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

export const SavedUrlModel = model<ISavedUrl>('SavedUrl', savedUrlSchema);
