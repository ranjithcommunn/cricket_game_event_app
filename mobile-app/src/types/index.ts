import { TypeKey } from '../config/types';

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'USER';

export interface AuthUser {
  id: string;
  name: string;
  username: string;
  role: UserRole;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export type Direction = 'up' | 'down';
export type Game = 'ball';

export interface UserSettings {
  defaultStake: number;
  direction: Direction;
  game: Game;
  selectorKeys: Partial<Record<TypeKey, string>>;
}

export interface SavedUrl {
  _id: string;
  userId: string;
  type: TypeKey;
  url: string;
  createdAt: string;
}

export interface SignalEvent {
  signal: Direction;
  timestamp: string;
}
