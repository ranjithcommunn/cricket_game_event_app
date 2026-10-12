import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import Constants from 'expo-constants';
import { getAccessToken, getRefreshToken, saveTokens, clearSession } from '../utils/secureStorage';
import { TokenPair } from '../types';

export const SERVER_URL =
  (Constants.expoConfig?.extra?.serverUrl as string | undefined) || 'http://localhost:9000';

export const api = axios.create({
  baseURL: `${SERVER_URL}/api`,
  headers: { 'Content-Type': 'application/json' },
});

let onAuthFailure: (() => void) | null = null;
export const setOnAuthFailure = (callback: () => void): void => {
  onAuthFailure = callback;
};

api.interceptors.request.use(async (config) => {
  const token = await getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let refreshPromise: Promise<TokenPair> | null = null;

const refreshTokens = async (): Promise<TokenPair> => {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) throw new Error('No refresh token available');

  const response = await axios.post(`${SERVER_URL}/api/auth/refresh`, { refreshToken });
  const tokens: TokenPair = response.data.tokens;
  await saveTokens(tokens);
  return tokens;
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;

    if (error.response?.status === 401 && originalRequest && !originalRequest._retried) {
      originalRequest._retried = true;
      try {
        refreshPromise ??= refreshTokens();
        const tokens = await refreshPromise;
        refreshPromise = null;

        originalRequest.headers = originalRequest.headers ?? {};
        originalRequest.headers.Authorization = `Bearer ${tokens.accessToken}`;
        return api.request(originalRequest);
      } catch (refreshError) {
        refreshPromise = null;
        await clearSession();
        onAuthFailure?.();
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);
