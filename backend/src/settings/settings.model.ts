import { Schema, model, Document, Types } from 'mongoose';
import { TypeKey } from '../config/types';

export type Direction = 'up' | 'down';
export type Game = 'ball';

export interface IUserSettings extends Document {
  userId: Types.ObjectId;
  defaultStake: number;
  direction: Direction;
  game: Game;
  selectorKeys: Partial<Record<TypeKey, string>>;
  updatedAt: Date;
}

const userSettingsSchema = new Schema<IUserSettings>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  defaultStake: { type: Number, default: 0, min: 0 },
  direction: { type: String, enum: ['up', 'down'], default: 'up' },
  game: { type: String, enum: ['ball'], default: 'ball' },
  selectorKeys: { type: Schema.Types.Mixed, default: {} },
  updatedAt: { type: Date, default: Date.now },
});

export const UserSettingsModel = model<IUserSettings>('UserSettings', userSettingsSchema);
