import { Schema, model, Document, Types } from 'mongoose';

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'USER';
export type UserStatus = 'active' | 'inactive';

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  status: UserStatus;
  refreshTokenHash: string | null;
  // Set to a random ID when the user logs in; cleared on logout.
  // A non-null value means the user is currently active on a device —
  // any new login attempt will be rejected until they log out.
  activeSessionId: string | null;
  activeSiteUrls: string[];
  createdAt: Date;
}

const userSchema = new Schema<IUser>({
  name: { type: String, required: true, trim: true },
  username: { type: String, required: true, unique: true, trim: true, lowercase: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'USER'], default: 'USER' },
  status: { type: String, enum: ['active', 'inactive'], default: 'active' },
  refreshTokenHash: { type: String, default: null },
  activeSessionId: { type: String, default: null },
  activeSiteUrls: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now },
});

export const UserModel = model<IUser>('User', userSchema);
