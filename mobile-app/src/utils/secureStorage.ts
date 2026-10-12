import * as SecureStore from 'expo-secure-store';
import { AuthUser, TokenPair } from '../types';

const ACCESS_TOKEN_KEY = 'accessToken';
const REFRESH_TOKEN_KEY = 'refreshToken';
const USER_KEY = 'authUser';

export const saveSession = async (tokens: TokenPair, user: AuthUser): Promise<void> => {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken),
    SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)),
  ]);
};

export const saveTokens = async (tokens: TokenPair): Promise<void> => {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken),
    SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken),
  ]);
};

export const loadSession = async (): Promise<{ tokens: TokenPair; user: AuthUser } | null> => {
  const [accessToken, refreshToken, userJson] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.getItemAsync(USER_KEY),
  ]);

  if (!accessToken || !refreshToken || !userJson) return null;

  return {
    tokens: { accessToken, refreshToken },
    user: JSON.parse(userJson) as AuthUser,
  };
};

export const getAccessToken = (): Promise<string | null> => SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
export const getRefreshToken = (): Promise<string | null> => SecureStore.getItemAsync(REFRESH_TOKEN_KEY);

export const clearSession = async (): Promise<void> => {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY),
    SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY),
    SecureStore.deleteItemAsync(USER_KEY),
  ]);
};
