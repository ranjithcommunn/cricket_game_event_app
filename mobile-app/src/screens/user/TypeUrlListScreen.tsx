import React from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Text, ActivityIndicator } from 'react-native-paper';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '../../navigation/types';
import { useUrlsQuery } from '../../api/urlsApi';

type Props = NativeStackScreenProps<HomeStackParamList, 'TypeUrlList'>;

const TypeUrlListScreen: React.FC<Props> = ({ route, navigation }) => {
  const { type, label } = route.params;
  const { data: urls, isLoading } = useUrlsQuery();

  const filtered = (urls ?? []).filter((u) => u.type === type);

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>{label} — Saved URLs</Text>

      {filtered.length === 0 ? (
        <Text style={styles.empty}>No URLs saved under this Type yet. Add one from the Add URL tab.</Text>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item._id}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.urlCard}
              onPress={() => navigation.navigate('WebViewScreen', { type: item.type, url: item.url })}
            >
              <Text style={styles.urlText}>{item.url}</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d1a', padding: 16 },
  center: { flex: 1, backgroundColor: '#0d0d1a', justifyContent: 'center' },
  heading: { color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 16 },
  empty: { color: '#aaa', textAlign: 'center', marginTop: 40 },
  urlCard: {
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
  },
  urlText: { color: '#fff' },
});

export default TypeUrlListScreen;
