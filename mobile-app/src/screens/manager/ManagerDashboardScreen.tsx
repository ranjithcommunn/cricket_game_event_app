import React from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { Text, ActivityIndicator } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppDispatch } from '../../store/hooks';
import { logout } from '../../store/authSlice';
import { useManagerDashboardQuery, ManagerUser } from '../../api/managerApi';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

// ── User card ─────────────────────────────────────────────────────────────────

const UserCard: React.FC<{ user: ManagerUser }> = ({ user }) => {
  const hasActive = user.activeSiteUrls.length > 0;

  return (
    <View style={[styles.card, hasActive && styles.cardActive]}>
      {/* Name + site count */}
      <View style={styles.cardHeader}>
        <View style={styles.onlineDot} />
        <View style={styles.userInfo}>
          <Text style={styles.userName}>{user.name}</Text>
          <Text style={styles.userSub}>@{user.username}</Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{user.siteCount} site{user.siteCount !== 1 ? 's' : ''}</Text>
        </View>
      </View>

      {/* Active sites */}
      {hasActive ? (
        <View style={styles.activeSites}>
          <Text style={styles.activeLabel}>Active now</Text>
          {user.activeSiteUrls.map((url, i) => {
            let hostname = url;
            try { hostname = new URL(url).hostname; } catch {}
            return (
              <View key={i} style={styles.siteChip}>
                <View style={styles.chipDot} />
                <Text style={styles.chipText}>{hostname}</Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={styles.noActive}>No site active</Text>
      )}
    </View>
  );
};

// ── Main screen ───────────────────────────────────────────────────────────────

const ManagerDashboardScreen: React.FC = () => {
  const dispatch = useAppDispatch();
  const { data, isLoading, refetch, isFetching } = useManagerDashboardQuery();

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Manager</Text>
          <Text style={styles.headerSub}>
            {data ? `${data.totalOnline} user${data.totalOnline !== 1 ? 's' : ''} online` : 'Live Dashboard'}
          </Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={() => dispatch(logout())}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <FlatList
          // iOS native-stack and tab headers are translucent; without this the
          // first row renders underneath them and cannot be scrolled clear.
          contentInsetAdjustmentBehavior="automatic"
          data={data?.users ?? []}
          keyExtractor={(u) => u.id}
          refreshControl={<RefreshControl refreshing={isFetching} onRefresh={() => void refetch()} tintColor={colors.accent} />}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => <UserCard user={item} />}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>No users online</Text>
            </View>
          }
        />
      )}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxxl + spacing.lg,
    paddingBottom: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerTitle: { ...typography.title, color: colors.accent },
  headerSub: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  logoutBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  logoutText: { ...typography.caption, color: colors.textSecondary },

  list: { padding: spacing.xl, gap: spacing.md },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    ...shadow.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardActive: {
    borderColor: colors.success + '50',
  },

  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  onlineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.success,
    flexShrink: 0,
  },
  userInfo: { flex: 1 },
  userName: { ...typography.body, color: colors.textPrimary, fontWeight: '600' },
  userSub: { ...typography.caption, color: colors.textMuted, marginTop: 1 },
  countBadge: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  countText: { ...typography.caption, color: colors.textSecondary },

  activeSites: { gap: spacing.xs },
  activeLabel: { ...typography.caption, color: colors.textMuted, marginBottom: 2 },
  siteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: '#0e2d1a',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  chipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  chipText: { ...typography.caption, color: colors.success, fontWeight: '600' },

  noActive: { ...typography.caption, color: colors.textMuted, fontStyle: 'italic' },

  emptyWrap: { flex: 1, alignItems: 'center', paddingTop: spacing.xxxl },
  emptyText: { ...typography.body, color: colors.textMuted },
});

export default ManagerDashboardScreen;
