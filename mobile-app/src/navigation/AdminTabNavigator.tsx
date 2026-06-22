import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { AdminTabParamList } from './types';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import AdminAnalyticsScreen from '../screens/admin/AdminAnalyticsScreen';

const Tab = createBottomTabNavigator<AdminTabParamList>();

const AdminTabNavigator: React.FC = () => (
  <Tab.Navigator
    screenOptions={{
      headerShown: false,
      tabBarStyle: { backgroundColor: '#1a1a2e' },
      tabBarActiveTintColor: '#4cd6c0',
      tabBarInactiveTintColor: '#888',
    }}
  >
    <Tab.Screen
      name="DashboardTab"
      component={AdminDashboardScreen}
      options={{
        title: 'Dashboard',
        tabBarIcon: ({ color, size }) => (
          <MaterialCommunityIcons name="view-dashboard" color={color} size={size} />
        ),
      }}
    />
    <Tab.Screen
      name="AnalyticsTab"
      component={AdminAnalyticsScreen}
      options={{
        title: 'Analytics',
        headerShown: true,
        headerStyle: { backgroundColor: '#1a1a2e' },
        headerTintColor: '#fff',
        tabBarIcon: ({ color, size }) => (
          <MaterialCommunityIcons name="chart-line" color={color} size={size} />
        ),
      }}
    />
  </Tab.Navigator>
);

export default AdminTabNavigator;
