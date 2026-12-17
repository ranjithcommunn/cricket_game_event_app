import React from 'react';
import { View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { UserTabParamList } from './types';
import HomeStackNavigator from './HomeStackNavigator';
import SettingsScreen from '../screens/user/SettingsScreen';
import AddUrlScreen from '../screens/user/AddUrlScreen';
import { useSocket } from '../hooks/useSocket';
import SignalAutomationProvider from '../providers/SignalAutomationProvider';
// Kept for the commented-out mount below.
// import FloatingNetworkWidget from '../components/FloatingNetworkWidget';
import LogoutButton from '../components/LogoutButton';
import { colors } from '../theme/tokens';

const Tab = createBottomTabNavigator<UserTabParamList>();

const headerStyle = { backgroundColor: colors.surface };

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
            tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
            tabBarActiveTintColor: colors.accent,
            tabBarInactiveTintColor: colors.textMuted,
          }}
        >
          <Tab.Screen
            name="HomeStack"
            component={HomeStackNavigator}
            options={({ route }) => {
              const focusedRoute = getFocusedRouteNameFromRoute(route) ?? 'Home';
              return {
                title: 'Home',
                headerShown: focusedRoute === 'Home',
                headerStyle,
                headerTintColor: colors.textPrimary,
                headerRight: () => <LogoutButton />,
                tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="home" color={color} size={size} />,
              };
            }}
          />
          <Tab.Screen
            name="SettingsTab"
            component={SettingsScreen}
            options={{
              title: 'Settings',
              headerShown: true,
              headerStyle,
              headerTintColor: colors.textPrimary,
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
              headerTintColor: colors.textPrimary,
              headerRight: () => <LogoutButton />,
              tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="link-plus" color={color} size={size} />,
            }}
          />
        </Tab.Navigator>
        {/*
          * Live latency indicator, hidden on request - it floated over the
          * content and was not information users act on. The component and
          * the latency it reads are both untouched, so restoring it is
          * uncommenting this line and its import.
          *
          * <FloatingNetworkWidget />
          */}
      </View>
    </SignalAutomationProvider>
  );
};

export default UserTabNavigator;
