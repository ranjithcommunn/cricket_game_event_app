import React, { useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Text, TextInput, Button, Menu, IconButton, ActivityIndicator } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { TYPE_TILES, TypeKey } from '../../config/types';
import { useCreateUrlMutation, useDeleteUrlMutation, useUrlsQuery } from '../../api/urlsApi';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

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
    <LinearGradient colors={gradients.background} style={styles.container}>
      <View style={styles.card}>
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
          outlineStyle={styles.inputOutline}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TouchableOpacity
          onPress={handleSave}
          disabled={createMutation.isPending}
          activeOpacity={0.85}
          style={styles.saveButtonWrapper}
        >
          <LinearGradient colors={gradients.accent} style={styles.saveButton}>
            {createMutation.isPending ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <Text style={styles.saveButtonText}>SAVE URL</Text>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionHeading}>Saved URLs</Text>
      <FlatList
        data={urls ?? []}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item, index }) => (
          <View style={styles.row}>
            <Text style={styles.index}>{index + 1}.</Text>
            <View style={styles.rowBody}>
              <Text style={styles.rowType}>
                {TYPE_TILES.find((t) => t.key === item.type)?.label ?? item.type}
              </Text>
              <Text style={styles.rowUrl}>{item.url}</Text>
            </View>
            <IconButton icon="delete" iconColor={colors.danger} onPress={() => deleteMutation.mutate(item._id)} />
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No URLs saved yet.</Text>}
      />
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.lg },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  label: { ...typography.caption, marginBottom: spacing.sm, marginTop: spacing.sm },
  sectionHeading: { ...typography.title, fontSize: 16, marginBottom: spacing.md, marginLeft: spacing.xs },
  dropdown: { alignSelf: 'flex-start', borderColor: colors.border },
  input: { marginBottom: spacing.xs, backgroundColor: colors.surfaceRaised },
  inputOutline: { borderRadius: radius.sm, borderColor: colors.border },
  error: { color: colors.danger, marginTop: spacing.sm },
  saveButtonWrapper: { borderRadius: radius.md, overflow: 'hidden', marginTop: spacing.lg },
  saveButton: { paddingVertical: spacing.md, alignItems: 'center', justifyContent: 'center' },
  saveButtonText: { color: colors.textPrimary, fontWeight: '700', fontSize: 14, letterSpacing: 1 },
  listContent: { paddingBottom: spacing.xxxl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    ...shadow.card,
  },
  index: { color: colors.textMuted, marginRight: spacing.sm },
  rowBody: { flex: 1 },
  rowType: { color: colors.textPrimary, fontWeight: '700' },
  rowUrl: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
});

export default AddUrlScreen;
