import { configureStore } from '@reduxjs/toolkit';
import authReducer from './authSlice';
import activeWebViewReducer from './activeWebViewSlice';
import signalReducer from './signalSlice';
import betAttemptReducer from './betAttemptSlice';

export const store = configureStore({
  reducer: {
    auth: authReducer,
    activeWebView: activeWebViewReducer,
    signal: signalReducer,
    betAttempt: betAttemptReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
