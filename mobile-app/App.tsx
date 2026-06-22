import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { Provider as ReduxProvider } from 'react-redux';
import { Provider as PaperProvider } from 'react-native-paper';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { store } from './src/store/store';
import { queryClient } from './src/api/queryClient';
import { setOnAuthFailure } from './src/config/api';
import { forceLogout } from './src/store/authSlice';
import RootNavigator from './src/navigation/RootNavigator';

export default function App() {
  useEffect(() => {
    setOnAuthFailure(() => store.dispatch(forceLogout()));
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ReduxProvider store={store}>
          <QueryClientProvider client={queryClient}>
            <PaperProvider>
              <StatusBar style="light" backgroundColor="#1a1a2e" translucent={false} />
              <NavigationContainer>
                <RootNavigator />
              </NavigationContainer>
            </PaperProvider>
          </QueryClientProvider>
        </ReduxProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
