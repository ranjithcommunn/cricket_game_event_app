import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { UserTabParamList } from './types';
import HomeStackNavigator from './HomeStackNavigator';
import SettingsScreen from '../screens/user/SettingsScreen';
import AddUrlScreen from '../screens/user/AddUrlScreen';
import { useSocket } from '../hooks/useSocket';
import SignalAutomationProvider from '../providers/SignalAutomationProvider';
import FloatingNetworkWidget from '../components/FloatingNetworkWidget';
import LogoutButton from '../components/LogoutButton';

const Tab = createBottomTabNavigator<UserTabParamList>();

const headerStyle = { backgroundColor: '#1a1a2e' };

const UserTabNavigator: React.FC = () => {
  // Keep the socket connected for the whole User session, not just while a
  // particular screen is mounted, so signals are never missed while
  // navigating between Home/Settings/Add URL.
  useSocket(true);

  return (
    <SignalAutomationProvider>
      <View style={{ flex: 1 }}>
        <Tab.Navigator
          screenOptions={{
            headerShown: false,
            tabBarStyle: { backgroundColor: '#1a1a2e' },
            tabBarActiveTintColor: '#4cd6c0',
            tabBarInactiveTintColor: '#888',
          }}
        >
          <Tab.Screen
            name="HomeStack"
            component={HomeStackNavigator}
            options={{
              title: 'Home',
              tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="home" color={color} size={size} />,
            }}
          />
          <Tab.Screen
            name="SettingsTab"
            component={SettingsScreen}
            options={{
              title: 'Settings',
              headerShown: true,
              headerStyle,
              headerTintColor: '#fff',
              headerRight: () => <LogoutButton />,
              tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="cog" color={color} size={size} />,
            }}
          />
          <Tab.Screen
            name="AddUrlTab"
            component={AddUrlScreen}
            options={{
              title: 'Add URL',
              headerShown: true,
              headerStyle,
              headerTintColor: '#fff',
              headerRight: () => <LogoutButton />,
              tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="link-plus" color={color} size={size} />,
            }}
          />
        </Tab.Navigator>
        <FloatingNetworkWidget />
      </View>
    </SignalAutomationProvider>
  );
};

export default UserTabNavigator;
