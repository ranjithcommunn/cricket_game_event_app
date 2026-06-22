import React from 'react';
import { IconButton } from 'react-native-paper';
import { useAppDispatch } from '../store/hooks';
import { logout } from '../store/authSlice';

const LogoutButton: React.FC = () => {
  const dispatch = useAppDispatch();
  return <IconButton icon="logout" iconColor="#fff" onPress={() => dispatch(logout())} />;
};

export default LogoutButton;
