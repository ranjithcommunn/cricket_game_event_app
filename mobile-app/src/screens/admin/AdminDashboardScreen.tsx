import React, { useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { Text, IconButton } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { useSocket } from '../../hooks/useSocket';
import { useVolumeButtons } from '../../hooks/useVolumeButtons';
import { logout } from '../../store/authSlice';
import { Direction } from '../../types';

const AdminDashboardScreen: React.FC = () => {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const isConnected = useAppSelector((state) => state.signal.isConnected);
  const { emitSignal } = useSocket(true);
  const insets = useSafeAreaInsets();

  const handleVolumeButton = useCallback((direction: Direction) => emitSignal(direction), [emitSignal]);
  useVolumeButtons(handleVolumeButton);

  return (
    <View style={[styles.container, { paddingTop: insets.top + 12 }]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Admin Panel</Text>
          <Text style={styles.subtitle}>{user?.name}</Text>
        </View>
        <IconButton icon="logout" iconColor="#fff" onPress={() => dispatch(logout())} />
      </View>

      <Text style={styles.status}>
        Status: {isConnected ? '🟢 Connected' : '🔴 Disconnected'}
      </Text>

      <View style={styles.centerArea}>
        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.signalButton, styles.downButton]}
            onPress={() => emitSignal('down')}
          >
            <Text style={styles.signalLabel}>DOWN</Text>
            <Text style={styles.signalValue}>0</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.signalButton, styles.upButton]}
            onPress={() => emitSignal('up')}
          >
            <Text style={styles.signalLabel}>UP</Text>
            <Text style={styles.signalValue}>1</Text>
          </TouchableOpacity>
        </View>

        {Platform.OS === 'android' && (
          <Text style={styles.hint}>Physical volume buttons also trigger Up/Down</Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0d0d1a',
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
  },
  subtitle: {
    fontSize: 14,
    color: '#aaa',
  },
  status: {
    color: '#aaa',
    textAlign: 'center',
    marginVertical: 16,
  },
  centerArea: {
    flex: 1,
    justifyContent: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 16,
  },
  signalButton: {
    flex: 1,
    height: 140,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  downButton: {
    backgroundColor: '#e63946',
  },
  upButton: {
    backgroundColor: '#2a9d8f',
  },
  signalLabel: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 6,
  },
  signalValue: {
    color: '#fff',
    fontSize: 40,
    fontWeight: 'bold',
  },
  hint: {
    color: '#666',
    textAlign: 'center',
    marginTop: 16,
    fontSize: 12,
  },
});

export default AdminDashboardScreen;
