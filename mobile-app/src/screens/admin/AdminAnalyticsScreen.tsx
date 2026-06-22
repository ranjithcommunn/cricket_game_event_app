import React from 'react';
import { View, StyleSheet, SectionList } from 'react-native';
import { Text, ActivityIndicator } from 'react-native-paper';
import { useAdminLogsQuery, useAdminUsersQuery, AdminUser, AdminLogEntry } from '../../api/adminApi';

type Row =
  | { kind: 'user'; data: AdminUser }
  | { kind: 'log'; data: AdminLogEntry };

const AdminAnalyticsScreen: React.FC = () => {
  const { data: users, isLoading: usersLoading } = useAdminUsersQuery();
  const { data: logs, isLoading: logsLoading } = useAdminLogsQuery();

  if (usersLoading || logsLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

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
    <View style={styles.container}>
      <SectionList
        sections={sections}
        keyExtractor={(item, index) =>
          item.kind === 'user' ? item.data.id : `${item.data.timestamp}_${index}`
        }
        renderSectionHeader={({ section }) => <Text style={styles.sectionHeader}>{section.title}</Text>}
        renderItem={({ item }) =>
          item.kind === 'user' ? (
            <View style={styles.row}>
              <Text style={[styles.dot, item.data.isOnline ? styles.dotOnline : styles.dotOffline]}>●</Text>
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
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0d0d1a' },
  center: { flex: 1, backgroundColor: '#0d0d1a', justifyContent: 'center' },
  listContent: { padding: 12 },
  sectionHeader: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
    backgroundColor: '#0d0d1a',
    paddingVertical: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  dot: { fontSize: 14, marginRight: 10 },
  dotOnline: { color: '#4cd6c0' },
  dotOffline: { color: '#555' },
  rowBody: { flex: 1 },
  rowTitle: { color: '#fff', fontWeight: 'bold' },
  rowSub: { color: '#999', fontSize: 12, marginTop: 2 },
});

export default AdminAnalyticsScreen;
