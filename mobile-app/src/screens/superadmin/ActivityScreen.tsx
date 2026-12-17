import React, { useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, Alert, RefreshControl } from 'react-native';
import { Text, ActivityIndicator, Snackbar, IconButton } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import {
  useAdminLogsQuery,
  useClearActivityLogsMutation,
  useClearSignalLogsMutation,
  useMarkSignalResultMutation,
} from '../../api/adminApi';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

type LogTab = 'ACTIVITY' | 'SIGNAL';

const ActivityScreen: React.FC = () => {
  const { data: logs, isLoading, isFetching, refetch } = useAdminLogsQuery();
  const clearActivity = useClearActivityLogsMutation();
  const clearSignals = useClearSignalLogsMutation();
  const markSignalResult = useMarkSignalResultMutation();
  const [tab, setTab] = useState<LogTab>('ACTIVITY');
  const [snackbar, setSnackbar] = useState<{ visible: boolean; message: string; isError: boolean }>({
    visible: false,
    message: '',
    isError: false,
  });

  const filteredLogs = (logs ?? []).filter((log) => log.type === tab);
  const isClearing = clearActivity.isPending || clearSignals.isPending;

  const handleClear = () => {
    const label = tab === 'ACTIVITY' ? 'general activity logs' : 'signal broadcast logs';
    Alert.alert(`Clear ${label}?`, 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: () => {
          const mutation = tab === 'ACTIVITY' ? clearActivity : clearSignals;
          mutation.mutate(undefined, {
            onSuccess: () => setSnackbar({ visible: true, message: 'Logs cleared', isError: false }),
            onError: () => setSnackbar({ visible: true, message: 'Failed to clear logs', isError: true }),
          });
        },
      },
    ]);
  };

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      <View style={styles.tabRow}>
        <TouchableOpacity activeOpacity={0.85} style={styles.tabWrapper} onPress={() => setTab('ACTIVITY')}>
          {tab === 'ACTIVITY' ? (
            <LinearGradient colors={gradients.accent} style={styles.tabOption}>
              <Text style={styles.tabTextActive}>General</Text>
            </LinearGradient>
          ) : (
            <View style={[styles.tabOption, styles.tabOptionInactive]}>
              <Text style={styles.tabTextInactive}>General</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity activeOpacity={0.85} style={styles.tabWrapper} onPress={() => setTab('SIGNAL')}>
          {tab === 'SIGNAL' ? (
            <LinearGradient colors={gradients.accent} style={styles.tabOption}>
              <Text style={styles.tabTextActive}>Up / Down</Text>
            </LinearGradient>
          ) : (
            <View style={[styles.tabOption, styles.tabOptionInactive]}>
              <Text style={styles.tabTextInactive}>Up / Down</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        <FlatList
          // iOS native-stack and tab headers are translucent; without this the
          // first row renders underneath them and cannot be scrolled clear.
          contentInsetAdjustmentBehavior="automatic"
          data={filteredLogs}
          keyExtractor={(item, index) => `${item.timestamp}_${index}`}
          refreshControl={
            <RefreshControl refreshing={isFetching && !isLoading} onRefresh={() => void refetch()} colors={[colors.accent]} />
          }
          ListHeaderComponent={
            <View style={styles.headerRow}>
              <Text style={styles.sectionHeader}>
                {tab === 'ACTIVITY' ? 'General Activity' : 'Signal Broadcasts'}
              </Text>
              <View style={styles.headerActions}>
                <IconButton
                  icon="refresh"
                  size={20}
                  iconColor={colors.accent}
                  disabled={isFetching}
                  onPress={() => refetch()}
                  style={styles.refreshButton}
                />
                <TouchableOpacity onPress={handleClear} disabled={isClearing}>
                  <Text style={styles.clearText}>{isClearing ? 'Clearing...' : 'Clear'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.row}>
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>
                  {item.action} — {item.username}
                </Text>
                <Text style={styles.rowSub}>{new Date(item.timestamp).toLocaleString()}</Text>
              </View>
              {item.type === 'SIGNAL' && item.id && (
                item.result === 'win' ? (
                  <View style={[styles.resultBadge, { backgroundColor: colors.success }]}>
                    <Text style={styles.resultBadgeText}>WON</Text>
                  </View>
                ) : item.result === 'loss' ? (
                  <View style={[styles.resultBadge, { backgroundColor: colors.down }]}>
                    <Text style={styles.resultBadgeText}>LOST</Text>
                  </View>
                ) : (
                  <View style={styles.resultButtons}>
                    <TouchableOpacity
                      style={[styles.resultBtn, { backgroundColor: colors.success }]}
                      onPress={() => markSignalResult.mutate({ id: item.id!, result: 'win' })}
                    >
                      <Text style={styles.resultBtnText}>W</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.resultBtn, { backgroundColor: colors.down }]}
                      onPress={() => markSignalResult.mutate({ id: item.id!, result: 'loss' })}
                    >
                      <Text style={styles.resultBtnText}>L</Text>
                    </TouchableOpacity>
                  </View>
                )
              )}
            </View>
          )}
          ListEmptyComponent={<Text style={styles.empty}>No entries yet.</Text>}
          contentContainerStyle={styles.listContent}
        />
      )}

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
  container: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  center: { flex: 1, justifyContent: 'center' },
  tabRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  tabWrapper: { flex: 1, borderRadius: radius.sm, overflow: 'hidden' },
  tabOption: { paddingVertical: spacing.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  tabOptionInactive: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  tabTextActive: { color: colors.textPrimary, fontWeight: '800', fontSize: 14 },
  tabTextInactive: { color: colors.textMuted, fontWeight: '600', fontSize: 14 },
  listContent: { paddingBottom: spacing.xxxl },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  sectionHeader: { ...typography.title, fontSize: 15 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  refreshButton: { margin: 0 },
  clearText: { color: colors.danger, fontWeight: '700', fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.sm,
    ...shadow.card,
  },
  rowBody: { flex: 1 },
  rowTitle: { color: colors.textPrimary, fontWeight: '700' },
  rowSub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxl },
  resultButtons: { flexDirection: 'row', gap: 6 },
  resultBtn: { width: 32, height: 32, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  resultBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  resultBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  resultBadgeText: { color: '#fff', fontWeight: '800', fontSize: 11 },
});

export default ActivityScreen;
