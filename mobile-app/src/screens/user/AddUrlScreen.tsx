import React, { useEffect, useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, useWindowDimensions, Modal, Pressable } from 'react-native';
import { Text, TextInput, Button, IconButton, ActivityIndicator, Snackbar } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { UserTabParamList } from '../../navigation/types';
import { TYPE_TILES, TypeKey } from '../../config/types';
import { useCreateUrlMutation, useDeleteUrlMutation, useUpdateUrlMutation, useUrlsQuery } from '../../api/urlsApi';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

// Home and Settings both render only `visible` tiles. The picker used to
// offer every key, so a URL could be saved against a type with no tile to
// open it from - and the extra rows ran the menu off the bottom of the
// screen. Label lookups below still search all tiles, so a URL already
// saved against a hidden type keeps showing its real name.
const VISIBLE_TILES = TYPE_TILES.filter((tile) => tile.visible);

type Props = BottomTabScreenProps<UserTabParamList, 'AddUrlTab'>;

const AddUrlScreen: React.FC<Props> = ({ route }) => {
  // Arriving from a Type's URL list, that Type is already the one the user
  // means - picking it again from a twelve-item list is pure friction.
  const presetType = route.params?.type;
  // Cap the picker at 60% of the viewport. The list itself scrolls, so this
  // only decides how much of the screen it takes, not how many types fit.
  const { height: windowHeight } = useWindowDimensions();
  const pickerMaxHeight = windowHeight * 0.6;

  const { data: urls } = useUrlsQuery();
  const createMutation = useCreateUrlMutation();
  const updateMutation = useUpdateUrlMutation();
  const deleteMutation = useDeleteUrlMutation();

  const [type, setType] = useState<TypeKey>(presetType ?? VISIBLE_TILES[0].key);
  const [url, setUrl] = useState('');

  // The tab stays mounted once visited, so initial state alone would ignore
  // a Type sent on a later visit - the picker would keep showing whichever
  // one happened to be chosen first.
  useEffect(() => {
    if (presetType) setType(presetType);
  }, [presetType]);
  const [menuVisible, setMenuVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{ visible: boolean; message: string; isError: boolean }>({
    visible: false,
    message: '',
    isError: false,
  });

  const selectedLabel = TYPE_TILES.find((t) => t.key === type)?.label ?? '';
  const isEditing = editingId !== null;

  const resetForm = () => {
    setEditingId(null);
    setType(VISIBLE_TILES[0].key);
    setUrl('');
    setError(null);
  };

  const startEdit = (id: string, currentType: TypeKey, currentUrl: string) => {
    setEditingId(id);
    setType(currentType);
    setUrl(currentUrl);
    setError(null);
  };

  const handleSave = () => {
    setError(null);
    const trimmedUrl = url.trim();
    if (!trimmedUrl.startsWith('https://')) {
      setError('URL must start with https://');
      return;
    }

    const duplicate = urls?.find((item) => item.url === trimmedUrl && item._id !== editingId);
    if (duplicate) {
      setError('This URL has already been added');
      return;
    }

    if (isEditing) {
      updateMutation.mutate(
        { id: editingId!, type, url: trimmedUrl },
        {
          onSuccess: () => {
            setSnackbar({ visible: true, message: 'URL updated', isError: false });
            resetForm();
          },
          onError: (err: any) => {
            const message = err.response?.data?.error ?? 'Failed to update URL';
            setError(message);
            setSnackbar({ visible: true, message, isError: true });
          },
        }
      );
      return;
    }

    createMutation.mutate(
      { type, url: trimmedUrl },
      {
        onSuccess: () => {
          setSnackbar({ visible: true, message: 'URL added', isError: false });
          setUrl('');
        },
        onError: (err: any) => {
          const message = err.response?.data?.error ?? 'Failed to save URL';
          setError(message);
          setSnackbar({ visible: true, message, isError: true });
        },
      }
    );
  };

  const handleDelete = (id: string) => {
    deleteMutation.mutate(id, {
      onSuccess: () => setSnackbar({ visible: true, message: 'URL deleted', isError: false }),
      onError: () => setSnackbar({ visible: true, message: 'Failed to delete URL', isError: true }),
    });
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.label}>{isEditing ? 'Edit URL' : 'Type'}</Text>
          {isEditing && (
            <TouchableOpacity onPress={resetForm}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
        {isEditing && <Text style={styles.label}>Type</Text>}
        {/*
          * A Modal with its own FlatList, not Paper's Menu.
          *
          * Menu caps its surface through contentStyle but does not clip what
          * overflows, so past about eight types the extra rows rendered
          * outside the panel and over the page behind it. Raising the cap
          * only moved where it broke. With twelve types and more coming, a
          * list that genuinely scrolls is the fix.
          */}
        <Button
          mode="outlined"
          onPress={() => setMenuVisible(true)}
          style={styles.dropdown}
          contentStyle={styles.dropdownContent}
          icon="chevron-down"
        >
          {selectedLabel}
        </Button>

        <Modal
          visible={menuVisible}
          transparent
          animationType="fade"
          onRequestClose={() => setMenuVisible(false)}
        >
          {/* Tapping anywhere off the sheet closes it, as a dropdown should. */}
          <Pressable style={styles.pickerBackdrop} onPress={() => setMenuVisible(false)}>
            <Pressable style={[styles.pickerSheet, { maxHeight: pickerMaxHeight }]}>
              <Text style={styles.pickerTitle}>Select Type</Text>
              <FlatList
                data={VISIBLE_TILES}
                keyExtractor={(tile) => tile.key}
                renderItem={({ item }) => {
                  const selected = item.key === type;
                  return (
                    <TouchableOpacity
                      style={[styles.pickerRow, selected && styles.pickerRowSelected]}
                      onPress={() => {
                        setType(item.key);
                        setMenuVisible(false);
                      }}
                    >
                      <View style={[styles.pickerDot, { backgroundColor: item.color }]} />
                      <Text style={[styles.pickerLabel, selected && styles.pickerLabelSelected]}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                }}
              />
            </Pressable>
          </Pressable>
        </Modal>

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
          disabled={isSaving}
          activeOpacity={0.85}
          style={styles.saveButtonWrapper}
        >
          <LinearGradient colors={gradients.accent} style={styles.saveButton}>
            {isSaving ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <Text style={styles.saveButtonText}>{isEditing ? 'UPDATE URL' : 'SAVE URL'}</Text>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>

      <Text style={styles.sectionHeading}>Saved URLs</Text>
      <FlatList
          // iOS native-stack and tab headers are translucent; without this the
          // first row renders underneath them and cannot be scrolled clear.
          contentInsetAdjustmentBehavior="automatic"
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
            <IconButton
              icon="pencil"
              iconColor={colors.accent}
              onPress={() => startEdit(item._id, item.type, item.url)}
            />
            <IconButton icon="delete" iconColor={colors.danger} onPress={() => handleDelete(item._id)} />
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No URLs saved yet.</Text>}
      />

      <Snackbar
        visible={snackbar.visible}
        onDismiss={() => setSnackbar((prev) => ({ ...prev, visible: false }))}
        duration={2500}
        style={{ backgroundColor: snackbar.isError ? colors.down : colors.success }}
        theme={{ colors: { inverseOnSurface: colors.textPrimary } }}
      >
        {snackbar.message}
      </Snackbar>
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
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cancelText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  label: { ...typography.caption, marginBottom: spacing.sm, marginTop: spacing.sm },
  sectionHeading: { ...typography.title, fontSize: 16, marginBottom: spacing.md, marginLeft: spacing.xs },
  dropdown: { alignSelf: 'flex-start', borderColor: colors.border },
  dropdownContent: { flexDirection: 'row-reverse', justifyContent: 'space-between' },
  pickerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  pickerSheet: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm,
    overflow: 'hidden',
  },
  pickerTitle: {
    ...typography.caption,
    color: colors.textMuted,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  pickerRowSelected: { backgroundColor: colors.surface },
  pickerDot: { width: 10, height: 10, borderRadius: 5, marginRight: spacing.md },
  pickerLabel: { ...typography.body, color: colors.textPrimary },
  pickerLabelSelected: { fontWeight: '700' },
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
