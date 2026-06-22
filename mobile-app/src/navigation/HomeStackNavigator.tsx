import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { HomeStackParamList } from './types';
import HomeScreen from '../screens/user/HomeScreen';
import TypeUrlListScreen from '../screens/user/TypeUrlListScreen';
import WebViewScreen from '../screens/user/WebViewScreen';
import LogoutButton from '../components/LogoutButton';
import { colors } from '../theme/tokens';

const Stack = createNativeStackNavigator<HomeStackParamList>();

const HomeStackNavigator: React.FC = () => (
  <Stack.Navigator
    screenOptions={{
      headerStyle: { backgroundColor: colors.surface },
      headerTintColor: colors.textPrimary,
    }}
  >
    <Stack.Screen
      name="Home"
      component={HomeScreen}
      options={{ title: 'Home', headerRight: () => <LogoutButton /> }}
    />
    <Stack.Screen
      name="TypeUrlList"
      component={TypeUrlListScreen}
      options={({ route }) => ({ title: route.params.label })}
    />
    <Stack.Screen name="WebViewScreen" component={WebViewScreen} />
  </Stack.Navigator>
);

export default HomeStackNavigator;
