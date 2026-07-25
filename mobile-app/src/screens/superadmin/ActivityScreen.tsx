import React, { useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, Alert, RefreshControl } from 'react-native';
import { Text, ActivityIndicator, Snackbar, IconButton } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import {
  useAdminLogsQuery,
  useBetStatsQuery,
  useClearActivityLogsMutation,
  useClearSignalLogsMutation,
  useMarkSignalResultMutation,
} from '../../api/adminApi';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

type LogTab = 'ACTIVITY' | 'SIGNAL' | 'BET_STATS';

const ActivityScreen: React.FC = () => {
  const { data: logs, isLoading, isFetching, refetch } = useAdminLogsQuery();
  const { data: betStats, isLoading: betStatsLoading, refetch: refetchBetStats } = useBetStatsQuery();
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

  const totalUsers = betStats?.length ?? 0;
  const totalBets = betStats?.reduce((s, u) => s + u.totalBets, 0) ?? 0;
  const totalStaked = betStats?.reduce((s, u) => s + u.totalStaked, 0) ?? 0;
  const avgStake = totalUsers > 0
    ? Math.round((betStats ?? []).reduce((s, u) => s + u.defaultStake, 0) / totalUsers)
    : 0;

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

        <TouchableOpacity activeOpacity={0.85} style={styles.tabWrapper} onPress={() => setTab('BET_STATS')}>
          {tab === 'BET_STATS' ? (
            <LinearGradient colors={gradients.accent} style={styles.tabOption}>
              <Text style={styles.tabTextActive}>Bet Stats</Text>
            </LinearGradient>
          ) : (
            <View style={[styles.tabOption, styles.tabOptionInactive]}>
              <Text style={styles.tabTextInactive}>Bet Stats</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {tab === 'BET_STATS' ? (
        betStatsLoading ? (
          <View style={styles.center}><ActivityIndicator /></View>
        ) : (
          <FlatList
            data={betStats ?? []}
            keyExtractor={(item) => item.userId}
            refreshControl={
              <RefreshControl refreshing={false} onRefresh={refetchBetStats} colors={[colors.accent]} />
            }
            ListHeaderComponent={
              <>
                <View style={styles.headerRow}>
                  <Text style={styles.sectionHeader}>User Bet Stats</Text>
                  <IconButton icon="refresh" size={20} iconColor={colors.accent} onPress={() => refetchBetStats()} style={styles.refreshButton} />
                </View>
                <View style={styles.summaryGrid}>
                  <LinearGradient colors={['#1a1a4e', '#16213e']} style={styles.summaryBox}>
                    <Text style={styles.summaryValue}>{totalUsers}</Text>
                    <Text style={styles.summaryLabel}>Total Users</Text>
                  </LinearGradient>
                  <LinearGradient colors={['#1a3a1a', '#0f2d0f']} style={styles.summaryBox}>
                    <Text style={styles.summaryValue}>{totalBets}</Text>
                    <Text style={styles.summaryLabel}>Total Bets</Text>
                  </LinearGradient>
                  <LinearGradient colors={['#3a1a1a', '#2d0f0f']} style={styles.summaryBox}>
                    <Text style={[styles.summaryValue, { color: colors.accent }]}>₹{totalStaked.toLocaleString()}</Text>
                    <Text style={styles.summaryLabel}>Total Staked</Text>
                  </LinearGradient>
                  <LinearGradient colors={['#2a1a3a', '#1a0f2d']} style={styles.summaryBox}>
                    <Text style={styles.summaryValue}>₹{avgStake.toLocaleString()}</Text>
                    <Text style={styles.summaryLabel}>Avg Stake</Text>
                  </LinearGradient>
                </View>
              </>
            }
            renderItem={({ item }) => (
              <View style={styles.row}>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>{item.name} (@{item.username})</Text>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>Stake Setup</Text>
                    <Text style={styles.statValue}>₹{item.defaultStake}</Text>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>Total Bets</Text>
                    <Text style={styles.statValue}>{item.totalBets}</Text>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>▲ Up</Text>
                    <Text style={[styles.statValue, { color: colors.success }]}>{item.upBets}</Text>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>▼ Down</Text>
                    <Text style={[styles.statValue, { color: colors.down }]}>{item.downBets}</Text>
                  </View>
                  <View style={[styles.statRow, styles.divider]} />
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>✓ Won</Text>
                    <Text style={[styles.statValue, { color: colors.success }]}>{item.wins}</Text>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>✗ Lost</Text>
                    <Text style={[styles.statValue, { color: colors.down }]}>{item.losses}</Text>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>⏳ Pending</Text>
                    <Text style={[styles.statValue, { color: colors.textMuted }]}>{item.pending}</Text>
                  </View>
                  <View style={styles.statRow}>
                    <Text style={styles.statLabel}>Total Staked</Text>
                    <Text style={[styles.statValue, styles.statHighlight]}>₹{item.totalStaked}</Text>
                  </View>
                  {item.lastBet && (
                    <Text style={styles.rowSub}>Last bet: {new Date(item.lastBet).toLocaleString()}</Text>
                  )}
                </View>
              </View>
            )}
            ListEmptyComponent={<Text style={styles.empty}>No bet data yet.</Text>}
            contentContainerStyle={styles.listContent}
          />
        )
      ) : isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        <FlatList
          data={filteredLogs}
          keyExtractor={(item, index) => `${item.timestamp}_${index}`}
          refreshControl={
            <RefreshControl refreshing={isFetching && !isLoading} onRefresh={refetch} colors={[colors.accent]} />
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
  statRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  statLabel: { color: colors.textSecondary, fontSize: 12 },
  statValue: { color: colors.textPrimary, fontSize: 12, fontWeight: '700' },
  statHighlight: { color: colors.accent },
  divider: { borderTopWidth: 1, borderTopColor: colors.border, marginVertical: 4 },
  resultButtons: { flexDirection: 'row', gap: 6 },
  resultBtn: { width: 32, height: 32, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  resultBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  resultBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  resultBadgeText: { color: '#fff', fontWeight: '800', fontSize: 11 },
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  summaryBox: {
    flex: 1,
    minWidth: '45%',
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.card,
  },
  summaryValue: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  summaryLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
});

export default ActivityScreen;
