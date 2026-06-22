import React, { useState } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { Text, TextInput, Button, Menu, IconButton } from 'react-native-paper';
import { TYPE_TILES, TypeKey } from '../../config/types';
import { useCreateUrlMutation, useDeleteUrlMutation, useUrlsQuery } from '../../api/urlsApi';

const AddUrlScreen: React.FC = () => {
  const { data: urls } = useUrlsQuery();
  const createMutation = useCreateUrlMutation();
  const deleteMutation = useDeleteUrlMutation();

  const [type, setType] = useState<TypeKey>(TYPE_TILES[0].key);
  const [url, setUrl] = useState('');
  const [menuVisible, setMenuVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedLabel = TYPE_TILES.find((t) => t.key === type)?.label ?? '';

  const handleSave = () => {
    setError(null);
    if (!url.startsWith('https://')) {
      setError('URL must start with https://');
      return;
    }
    createMutation.mutate(
      { type, url: url.trim() },
      {
        onSuccess: () => setUrl(''),
        onError: (err: any) => setError(err.response?.data?.error ?? 'Failed to save URL'),
      }
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Add URL</Text>

      <Text style={styles.label}>Type</Text>
      <Menu
        visible={menuVisible}
        onDismiss={() => setMenuVisible(false)}
        anchor={
          <Button mode="outlined" onPress={() => setMenuVisible(true)} style={styles.dropdown}>
            {selectedLabel}
          </Button>
        }
      >
        {TYPE_TILES.map((tile) => (
          <Menu.Item
            key={tile.key}
            title={tile.label}
            onPress={() => {
              setType(tile.key);
              setMenuVisible(false);
            }}
          />
        ))}
      </Menu>

      <Text style={styles.label}>URL</Text>
      <TextInput
        mode="outlined"
        placeholder="https://..."
        autoCapitalize="none"
        value={url}
        onChangeText={setUrl}
        style={styles.input}
      />

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Button mode="contained" onPress={handleSave} loading={createMutation.isPending} style={styles.saveButton}>
        Save URL
      </Button>

      <Text style={[styles.label, styles.section]}>Saved URLs</Text>
      <FlatList
        data={urls ?? []}
        keyExtractor={(item) => item._id}
        renderItem={({ item, index }) => (
          <View style={styles.row}>
            <Text style={styles.index}>{index + 1}.</Text>
            <View style={styles.rowBody}>
              <Text style={styles.rowType}>
                {TYPE_TILES.find((t) => t.key === item.type)?.label ?? item.type}
              </Text>
              <Text style={styles.rowUrl}>{item.url}</Text>
            </View>
            <IconButton
              icon="delete"
              iconColor="#e63946"
              onPress={() => deleteMutation.mutate(item._id)}
            />
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No URLs saved yet.</Text>}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d1a', padding: 16 },
  heading: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 16 },
  label: { color: '#aaa', marginBottom: 6, marginTop: 8 },
  section: { marginTop: 24, fontSize: 16, color: '#fff' },
  dropdown: { alignSelf: 'flex-start' },
  input: { marginBottom: 4 },
  error: { color: '#ff6b6b', marginTop: 8 },
  saveButton: { marginTop: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  index: { color: '#888', marginRight: 8 },
  rowBody: { flex: 1 },
  rowType: { color: '#fff', fontWeight: 'bold' },
  rowUrl: { color: '#aaa', fontSize: 12 },
  empty: { color: '#888', textAlign: 'center', marginTop: 24 },
});

export default AddUrlScreen;
