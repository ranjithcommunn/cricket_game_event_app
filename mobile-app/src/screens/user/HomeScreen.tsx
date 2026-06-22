import React, { useEffect, useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Text } from 'react-native-paper';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '../../navigation/types';
import { TYPE_TILES } from '../../config/types';
import { useAppSelector } from '../../store/hooks';

type Props = NativeStackScreenProps<HomeStackParamList, 'Home'>;

const STALE_AFTER_MS = 60_000;

const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { isConnected, lastSignal } = useAppSelector((state) => state.signal);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(interval);
  }, []);

  const isStale = !lastSignal || now - new Date(lastSignal.timestamp).getTime() > STALE_AFTER_MS;

  return (
    <View style={styles.container}>
      <View style={styles.liveSignalCard}>
        <Text style={styles.liveSignalLabel}>LIVE SIGNAL</Text>
        {lastSignal && !isStale ? (
          <Text style={styles.liveSignalValue}>
            {lastSignal.signal.toUpperCase()} at {new Date(lastSignal.timestamp).toLocaleTimeString()}
          </Text>
        ) : (
          <Text style={styles.liveSignalWaiting}>Waiting for message...</Text>
        )}
        <Text style={styles.connectionText}>{isConnected ? '🟢 Connected' : '🔴 Disconnected'}</Text>
      </View>

      <Text style={styles.heading}>Select a Type</Text>
      <FlatList
        data={TYPE_TILES}
        keyExtractor={(item) => item.key}
        numColumns={3}
        contentContainerStyle={styles.grid}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={[styles.tile, { backgroundColor: item.color }]}
            onPress={() => navigation.navigate('TypeUrlList', { type: item.key, label: item.label })}
          >
            <Text style={styles.tileLabel}>{item.label}</Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0d0d1a',
    padding: 12,
  },
  liveSignalCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  liveSignalLabel: {
    color: '#888',
    fontSize: 12,
    letterSpacing: 1,
    marginBottom: 6,
  },
  liveSignalValue: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  liveSignalWaiting: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  connectionText: {
    color: '#ccc',
    fontSize: 13,
    marginTop: 8,
  },
  heading: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginVertical: 12,
    marginLeft: 4,
  },
  grid: {
    gap: 12,
  },
  tile: {
    flex: 1,
    aspectRatio: 1,
    margin: 6,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  tileLabel: {
    color: '#fff',
    fontWeight: 'bold',
    textAlign: 'center',
  },
});

export default HomeScreen;
