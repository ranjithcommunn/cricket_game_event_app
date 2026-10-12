import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SuperAdminTabParamList } from './types';
import UsersScreen from '../screens/superadmin/UsersScreen';
import ActivityScreen from '../screens/superadmin/ActivityScreen';
import LogoutButton from '../components/LogoutButton';
import { colors } from '../theme/tokens';

const Tab = createBottomTabNavigator<SuperAdminTabParamList>();

const headerStyle = { backgroundColor: colors.surface };

const SuperAdminTabNavigator: React.FC = () => {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: true,
        headerStyle,
        headerTintColor: colors.textPrimary,
        headerRight: () => <LogoutButton />,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
      }}
    >
      <Tab.Screen
        name="UsersTab"
        component={UsersScreen}
        options={{
          title: 'Users',
          tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="account-group" color={color} size={size} />,
        }}
      />
      <Tab.Screen
        name="ActivityTab"
        component={ActivityScreen}
        options={{
          title: 'Activity',
          tabBarIcon: ({ color, size }) => <MaterialCommunityIcons name="history" color={color} size={size} />,
        }}
      />
    </Tab.Navigator>
  );
};

export default SuperAdminTabNavigator;
