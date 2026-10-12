import React, { useEffect } from 'react';
import { View, ActivityIndicator, StyleSheet } from 'react-native';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { restoreSession } from '../store/authSlice';
import LoginScreen from '../screens/LoginScreen';
import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import ManagerDashboardScreen from '../screens/manager/ManagerDashboardScreen';
import SuperAdminTabNavigator from './SuperAdminTabNavigator';
import UserTabNavigator from './UserTabNavigator';
import { colors } from '../theme/tokens';

const RootNavigator: React.FC = () => {
  const dispatch = useAppDispatch();
  const { user, status } = useAppSelector((state) => state.auth);

  useEffect(() => {
    dispatch(restoreSession());
  }, [dispatch]);

  if (status === 'idle' || status === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (!user) {
    return <LoginScreen />;
  }

  if (user.role === 'SUPER_ADMIN') return <SuperAdminTabNavigator />;
  if (user.role === 'ADMIN') return <AdminDashboardScreen />;
  if (user.role === 'MANAGER') return <ManagerDashboardScreen />;
  return <UserTabNavigator />;
};

const styles = StyleSheet.create({
  center: { flex: 1, backgroundColor: colors.background, justifyContent: 'center' },
});

export default RootNavigator;
