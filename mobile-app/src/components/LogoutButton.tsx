import React from 'react';
import { View } from 'react-native';
import { IconButton } from 'react-native-paper';
import { useAppDispatch } from '../store/hooks';
import { logout } from '../store/authSlice';

const LogoutButton: React.FC = () => {
  const dispatch = useAppDispatch();
  return (
    <View style={{ height: 44, width: 44, justifyContent: 'center', alignItems: 'center' }}>
      <IconButton
        icon="logout"
        iconColor="#fff"
        size={20}
        style={{ margin: 0 }}
        onPress={() => dispatch(logout())}
      />
    </View>
  );
};

export default LogoutButton;
