import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { UserTabParamList } from './types';
import HomeStackNavigator from './HomeStackNavigator';
import SettingsScreen from '../screens/user/SettingsScreen';
import AddUrlScreen from '../screens/user/AddUrlScreen';
import { useSocket } from '../hooks/useSocket';
import SignalAutomationProvider from '../providers/SignalAutomationProvider';

const Tab = createBottomTabNavigator<UserTabParamList>();

const UserTabNavigator: React.FC = () => {
  // Keep the socket connected for the whole User session, not just while a
  // particular screen is mounted, so signals are never missed while
  // navigating between Home/Settings/Add URL.
  useSocket(true);

  return (
    <SignalAutomationProvider>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
          tabBarStyle: { backgroundColor: '#1a1a2e' },
          tabBarActiveTintColor: '#4cd6c0',
          tabBarInactiveTintColor: '#888',
        }}
      >
        <Tab.Screen name="HomeStack" component={HomeStackNavigator} options={{ title: 'Home' }} />
        <Tab.Screen name="SettingsTab" component={SettingsScreen} options={{ title: 'Settings' }} />
        <Tab.Screen name="AddUrlTab" component={AddUrlScreen} options={{ title: 'Add URL' }} />
      </Tab.Navigator>
    </SignalAutomationProvider>
  );
};

export default UserTabNavigator;
