import React from 'react';
import { View, StyleSheet, SectionList } from 'react-native';
import { Text, ActivityIndicator } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAdminLogsQuery, useAdminUsersQuery, AdminUser, AdminLogEntry } from '../../api/adminApi';
import LogoutButton from '../../components/LogoutButton';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

type Row =
  | { kind: 'user'; data: AdminUser }
  | { kind: 'log'; data: AdminLogEntry };

const SuperAdminScreen: React.FC = () => {
  const { data: users, isLoading: usersLoading } = useAdminUsersQuery();
  const { data: logs, isLoading: logsLoading } = useAdminLogsQuery();
  const insets = useSafeAreaInsets();

  const sections = [
    {
      title: `Users (${users?.length ?? 0})`,
      data: (users ?? []).map((u): Row => ({ kind: 'user', data: u })),
    },
    {
      title: 'Recent Activity',
      data: (logs ?? []).map((l): Row => ({ kind: 'log', data: l })),
    },
  ];

  return (
    <LinearGradient colors={gradients.background} style={[styles.container, { paddingTop: insets.top + spacing.lg }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Super Admin</Text>
        <LogoutButton />
      </View>

      {usersLoading || logsLoading ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item, index) =>
            item.kind === 'user' ? item.data.id : `${item.data.timestamp}_${index}`
          }
          renderSectionHeader={({ section }) => <Text style={styles.sectionHeader}>{section.title}</Text>}
          renderItem={({ item }) =>
            item.kind === 'user' ? (
              <View style={styles.row}>
                <View style={[styles.dot, item.data.isOnline ? styles.dotOnline : styles.dotOffline]} />
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>
                    {item.data.name} ({item.data.username})
                  </Text>
                  <Text style={styles.rowSub}>
                    {item.data.role} · {item.data.isOnline ? 'Online' : 'Offline'}
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.row}>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle}>
                    {item.data.action} — {item.data.username}
                  </Text>
                  <Text style={styles.rowSub}>{new Date(item.data.timestamp).toLocaleString()}</Text>
                </View>
              </View>
            )
          }
          contentContainerStyle={styles.listContent}
          stickySectionHeadersEnabled={false}
        />
      )}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: spacing.lg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  title: { ...typography.title },
  center: { flex: 1, justifyContent: 'center' },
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

export default SuperAdminScreen;
