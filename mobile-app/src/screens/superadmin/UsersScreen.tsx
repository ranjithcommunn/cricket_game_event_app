import React from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { Text, ActivityIndicator } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { useAdminUsersQuery } from '../../api/adminApi';
import { useAppSelector } from '../../store/hooks';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

const StatCard: React.FC<{ label: string; value: number; colors: readonly [string, string] }> = ({
  label,
  value,
  colors: gradientColors,
}) => (
  <LinearGradient colors={gradientColors} style={styles.statCard}>
    <Text style={styles.statValue}>{value}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </LinearGradient>
);

const UsersScreen: React.FC = () => {
  const { data: allUsers, isLoading } = useAdminUsersQuery();
  const currentUser = useAppSelector((state) => state.auth.user);

  // Super Admin accounts are never the audience here — only show the
  // Admin/User accounts being monitored.
  const users = allUsers?.filter((u) => u.role !== 'SUPER_ADMIN');

  const total = users?.length ?? 0;
  const online = users?.filter((u) => u.isOnline).length ?? 0;
  const offline = total - online;

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      {currentUser && <Text style={styles.greeting}>Hi, {currentUser.name}</Text>}

      <View style={styles.statsRow}>
        <StatCard label="Total Users" value={total} colors={gradients.accent} />
        <StatCard label="Online" value={online} colors={gradients.up} />
        <StatCard label="Offline" value={offline} colors={gradients.down} />
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        <FlatList
          data={users ?? []}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={<Text style={styles.sectionHeader}>Users ({total})</Text>}
          renderItem={({ item }) => (
            <View style={styles.row}>
              <View style={[styles.dot, item.isOnline ? styles.dotOnline : styles.dotOffline]} />
              <View style={styles.rowBody}>
                <Text style={styles.rowTitle}>
                  {item.name} ({item.username})
                </Text>
                <Text style={styles.rowSub}>
                  {item.role} · {item.isOnline ? 'Online' : 'Offline'}
                </Text>
              </View>
            </View>
          )}
          contentContainerStyle={styles.listContent}
        />
      )}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  center: { flex: 1, justifyContent: 'center' },
  greeting: {
    ...typography.body,
    fontSize: 14,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  statCard: {
    flex: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.lg,
    alignItems: 'center',
    ...shadow.card,
  },
  statValue: { fontSize: 24, fontWeight: '800', color: colors.textPrimary },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 2,
  },
  listContent: { paddingBottom: spacing.xxxl },
  sectionHeader: {
    ...typography.title,
    fontSize: 15,
    paddingVertical: spacing.sm,
  },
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
  dot: { width: 9, height: 9, borderRadius: 5, marginRight: spacing.md },
  dotOnline: { backgroundColor: colors.accent },
  dotOffline: { backgroundColor: colors.textMuted },
  rowBody: { flex: 1 },
  rowTitle: { color: colors.textPrimary, fontWeight: '700' },
  rowSub: { color: colors.textSecondary, fontSize: 12, marginTop: 2 },
});

export default UsersScreen;
