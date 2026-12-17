import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Text, TextInput, ActivityIndicator, Snackbar } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { useSettingsQuery, useUpdateSettingsMutation } from '../../api/settingsApi';
import { TYPE_TILES, TypeKey, DEFAULT_SELECTOR_KEYS } from '../../config/types';

// allPanel / newWorld / world777 share one selector key — only allPanel is
// shown in the UI; changes propagate to all three under the hood.
const GROUPED_TYPE_KEYS: TypeKey[] = ['allPanel', 'newWorld', 'world777'];
const GROUPED_LABEL = 'All Panel';
const UNGROUPED_TILES = TYPE_TILES.filter(
  (tile) => tile.visible && !GROUPED_TYPE_KEYS.includes(tile.key)
);
import { Direction, UserSettings } from '../../types';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

const SettingsScreen: React.FC = () => {
  const { data: settings, isLoading } = useSettingsQuery();
  const updateMutation = useUpdateSettingsMutation();

  const [defaultStake, setDefaultStake] = useState('0');
  const [direction, setDirection] = useState<Direction>('up');
  const [selectorKeys, setSelectorKeys] = useState<Partial<Record<TypeKey, string>>>({});
  const [snackbar, setSnackbar] = useState<{ visible: boolean; message: string; isError: boolean }>({
    visible: false,
    message: '',
    isError: false,
  });

  useEffect(() => {
    if (settings) {
      setDefaultStake(String(settings.defaultStake));
      setDirection(settings.direction);
      // Show the defaults rather than blank boxes, so the user can see what
      // is in use and change it. Their own value takes precedence - but only
      // a real one: a stored "" would otherwise spread over the default and
      // put the empty box back, which is the thing being fixed.
      const stored = Object.fromEntries(
        Object.entries(settings.selectorKeys ?? {}).filter(([, v]) => (v ?? '').trim() !== '')
      );
      setSelectorKeys({ ...DEFAULT_SELECTOR_KEYS, ...stored });
    }
  }, [settings]);

  const handleGroupedSelectorChange = (value: string) => {
    setSelectorKeys((prev) => {
      const next = { ...prev };
      GROUPED_TYPE_KEYS.forEach((key) => {
        next[key] = value;
      });
      return next;
    });
  };

  const handleSave = () => {
    const payload: UserSettings = {
      defaultStake: Number(defaultStake) || 0,
      direction,
      game: 'ball',
      // Trim before saving so the stored value matches a registry key
      // exactly; an empty remainder is dropped rather than stored blank.
      selectorKeys: Object.fromEntries(
        Object.entries(selectorKeys)
          .map(([k, v]) => [k, (v ?? '').trim()])
          .filter(([, v]) => v !== '')
      ),
    };
    updateMutation.mutate(payload, {
      onSuccess: () => setSnackbar({ visible: true, message: 'Settings saved', isError: false }),
      onError: () => setSnackbar({ visible: true, message: 'Failed to save settings', isError: true }),
    });
  };

  if (isLoading) {
    return (
      <LinearGradient colors={gradients.background} style={styles.center}>
        <ActivityIndicator />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      <ScrollView
          // iOS native-stack and tab headers are translucent; without this the
          // first row renders underneath them and cannot be scrolled clear.
          contentInsetAdjustmentBehavior="automatic"
          // The selector-key rows run past the fold, so on iOS the keyboard
          // covered whichever one was being typed into - you could not see
          // the field you were editing. This insets the scroll view by the
          // keyboard's height so the focused row stays visible. Android is
          // handled by softwareKeyboardLayoutMode: "resize" in app.json.
          automaticallyAdjustKeyboardInsets
          // Move between fields in one tap rather than dismiss-then-tap.
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.label}>Default Stake</Text>
          <TextInput
            mode="outlined"
            keyboardType="numeric"
            value={defaultStake}
            onChangeText={setDefaultStake}
            style={styles.input}
            outlineStyle={styles.inputOutline}
          />

          <Text style={styles.label}>Direction</Text>
          <View style={styles.directionRow}>
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.directionOptionWrapper}
              onPress={() => setDirection('up')}
            >
              {direction === 'up' ? (
                <LinearGradient colors={gradients.up} style={styles.directionOption}>
                  <Text style={styles.directionTextActive}>Up</Text>
                </LinearGradient>
              ) : (
                <View style={[styles.directionOption, styles.directionOptionInactive]}>
                  <Text style={styles.directionTextInactive}>Up</Text>
                </View>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.directionOptionWrapper}
              onPress={() => setDirection('down')}
            >
              {direction === 'down' ? (
                <LinearGradient colors={gradients.down} style={styles.directionOption}>
                  <Text style={styles.directionTextActive}>Down</Text>
                </LinearGradient>
              ) : (
                <View style={[styles.directionOption, styles.directionOptionInactive]}>
                  <Text style={styles.directionTextInactive}>Down</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Game</Text>
          <View style={styles.gameChip}>
            <Text style={styles.gameChipText}>Ball</Text>
            <Text style={styles.gameChipHint}>only option for now</Text>
          </View>
        </View>

        <Text style={styles.sectionHeading}>Selector Keys (per Type)</Text>
        <View style={styles.card}>
          <View style={[styles.selectorRow, styles.selectorRowFirst]}>
            <Text style={styles.selectorLabel}>{GROUPED_LABEL}</Text>
            <TextInput
              mode="outlined"
              dense
              autoCorrect={false}
              autoCapitalize="none"
              spellCheck={false}
              autoComplete="off"
              returnKeyType="done"
              placeholder="e.g. gameball"
              value={selectorKeys?.[GROUPED_TYPE_KEYS[0]] ?? ''}
              onChangeText={handleGroupedSelectorChange}
              style={styles.selectorInput}
              outlineStyle={styles.inputOutline}
            />
          </View>
          {UNGROUPED_TILES.map((tile) => (
            <View key={tile.key} style={styles.selectorRow}>
              <Text style={styles.selectorLabel}>{tile.label}</Text>
              <TextInput
                mode="outlined"
                dense
                autoCorrect={false}
                autoCapitalize="none"
                spellCheck={false}
                autoComplete="off"
                returnKeyType="done"
                placeholder="e.g. gameball"
                value={selectorKeys?.[tile.key] ?? ''}
                onChangeText={(value) => setSelectorKeys((prev) => ({ ...prev, [tile.key]: value }))}
                style={styles.selectorInput}
                outlineStyle={styles.inputOutline}
              />
            </View>
          ))}
        </View>

        <TouchableOpacity
          onPress={handleSave}
          disabled={updateMutation.isPending}
          activeOpacity={0.85}
          style={styles.saveButtonWrapper}
        >
          <LinearGradient colors={gradients.accent} style={styles.saveButton}>
            {updateMutation.isPending ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <Text style={styles.saveButtonText}>SAVE SETTINGS</Text>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </ScrollView>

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
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center' },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  label: { ...typography.caption, marginBottom: spacing.sm, marginTop: spacing.md },
  sectionHeading: { ...typography.title, fontSize: 16, marginBottom: spacing.md, marginLeft: spacing.xs },
  input: { marginBottom: spacing.xs, backgroundColor: colors.surfaceRaised },
  inputOutline: { borderRadius: radius.sm, borderColor: colors.border },
  directionRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
  directionOptionWrapper: { flex: 1, borderRadius: radius.sm, overflow: 'hidden' },
  directionOption: {
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  directionOptionInactive: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
  },
  directionTextActive: { color: colors.textPrimary, fontWeight: '800', fontSize: 15 },
  directionTextInactive: { color: colors.textMuted, fontWeight: '600', fontSize: 15 },
  gameChip: {
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  gameChipText: { color: colors.textPrimary, fontWeight: '700', fontSize: 15 },
  gameChipHint: { color: colors.textMuted, fontSize: 12 },
  selectorRow: {
    marginBottom: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  selectorRowFirst: { paddingTop: 0, borderTopWidth: 0 },
  selectorLabel: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.xs, fontSize: 13 },
  selectorInput: { backgroundColor: colors.surfaceRaised },
  saveButtonWrapper: { borderRadius: radius.md, overflow: 'hidden' },
  saveButton: { paddingVertical: spacing.lg, alignItems: 'center', justifyContent: 'center' },
  saveButtonText: { color: colors.textPrimary, fontWeight: '700', fontSize: 15, letterSpacing: 1 },
});

export default SettingsScreen;
