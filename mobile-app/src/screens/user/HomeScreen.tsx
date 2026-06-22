import React from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Text } from 'react-native-paper';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '../../navigation/types';
import { TYPE_TILES } from '../../config/types';
import { useAppSelector } from '../../store/hooks';

type Props = NativeStackScreenProps<HomeStackParamList, 'Home'>;

const HomeScreen: React.FC<Props> = ({ navigation }) => {
  const { isConnected, lastSignal } = useAppSelector((state) => state.signal);

  return (
    <View style={styles.container}>
      <View style={styles.statusBar}>
        <Text style={styles.statusText}>{isConnected ? '🟢 Connected' : '🔴 Disconnected'}</Text>
        {lastSignal ? (
          <Text style={styles.statusText}>
            Last signal: {lastSignal.signal.toUpperCase()} at{' '}
            {new Date(lastSignal.timestamp).toLocaleTimeString()}
          </Text>
        ) : (
          <Text style={styles.statusTextMuted}>No signal received yet</Text>
        )}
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
  statusBar: {
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  statusText: {
    color: '#ccc',
    fontSize: 13,
  },
  statusTextMuted: {
    color: '#666',
    fontSize: 13,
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
