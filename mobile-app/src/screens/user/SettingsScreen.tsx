import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Text, TextInput, Button, SegmentedButtons, ActivityIndicator } from 'react-native-paper';
import { useSettingsQuery, useUpdateSettingsMutation } from '../../api/settingsApi';
import { TYPE_TILES, TypeKey } from '../../config/types';
import { Direction, UserSettings } from '../../types';

const SettingsScreen: React.FC = () => {
  const { data: settings, isLoading } = useSettingsQuery();
  const updateMutation = useUpdateSettingsMutation();

  const [defaultStake, setDefaultStake] = useState('0');
  const [direction, setDirection] = useState<Direction>('up');
  const [selectorKeys, setSelectorKeys] = useState<Partial<Record<TypeKey, string>>>({});

  useEffect(() => {
    if (settings) {
      setDefaultStake(String(settings.defaultStake));
      setDirection(settings.direction);
      setSelectorKeys(settings.selectorKeys);
    }
  }, [settings]);

  const handleSave = () => {
    const payload: UserSettings = {
      defaultStake: Number(defaultStake) || 0,
      direction,
      game: 'ball',
      selectorKeys,
    };
    updateMutation.mutate(payload);
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Settings</Text>

      <Text style={styles.label}>Default Stake</Text>
      <TextInput
        mode="outlined"
        keyboardType="numeric"
        value={defaultStake}
        onChangeText={setDefaultStake}
        style={styles.input}
      />

      <Text style={styles.label}>Direction</Text>
      <SegmentedButtons
        value={direction}
        onValueChange={(value) => setDirection(value as Direction)}
        buttons={[
          { value: 'up', label: 'Up' },
          { value: 'down', label: 'Down' },
        ]}
        style={styles.segmented}
      />

      <Text style={styles.label}>Game</Text>
      <SegmentedButtons value="ball" onValueChange={() => {}} buttons={[{ value: 'ball', label: 'Ball' }]} />

      <Text style={[styles.label, styles.section]}>Selector Keys (per Type)</Text>
      {TYPE_TILES.map((tile) => (
        <View key={tile.key} style={styles.selectorRow}>
          <Text style={styles.selectorLabel}>{tile.label}</Text>
          <TextInput
            mode="outlined"
            dense
            placeholder="e.g. gameball"
            value={selectorKeys[tile.key] ?? ''}
            onChangeText={(value) => setSelectorKeys((prev) => ({ ...prev, [tile.key]: value }))}
            style={styles.selectorInput}
          />
        </View>
      ))}

      <Button
        mode="contained"
        onPress={handleSave}
        loading={updateMutation.isPending}
        style={styles.saveButton}
      >
        Save Settings
      </Button>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d1a' },
  center: { flex: 1, backgroundColor: '#0d0d1a', justifyContent: 'center' },
  content: { padding: 16, paddingBottom: 48 },
  heading: { color: '#fff', fontSize: 20, fontWeight: 'bold', marginBottom: 16 },
  label: { color: '#aaa', marginBottom: 6, marginTop: 12 },
  section: { marginTop: 24, fontSize: 16, color: '#fff' },
  input: { marginBottom: 4 },
  segmented: { marginBottom: 4 },
  selectorRow: { marginBottom: 10 },
  selectorLabel: { color: '#ccc', marginBottom: 4, fontSize: 13 },
  selectorInput: {},
  saveButton: { marginTop: 24, paddingVertical: 4 },
});

export default SettingsScreen;
