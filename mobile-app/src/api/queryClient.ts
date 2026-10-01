import { AppState, AppStateStatus, Platform } from 'react-native';
import { QueryClient, focusManager } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000,
    },
  },
});

// React Query's refetchOnWindowFocus/refetchInterval-on-resume behavior is
// driven by `focusManager`, which defaults to listening for the web
// `window` focus event — a no-op in React Native, so queries (e.g. the
// Super Admin activity log) would sit stale after the app comes back from
// the background until its next scheduled refetchInterval tick. Bridge it
// to RN's AppState so resuming the app immediately revalidates.
export const setUpQueryFocusManager = (): (() => void) => {
  const onAppStateChange = (status: AppStateStatus) => {
    if (Platform.OS !== 'web') {
      focusManager.setFocused(status === 'active');
    }
  };
  const subscription = AppState.addEventListener('change', onAppStateChange);
  return () => subscription.remove();
};
