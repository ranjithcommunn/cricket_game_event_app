import React, { useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, Modal, Alert } from 'react-native';
import { Text, ActivityIndicator, TextInput, Switch, Snackbar, IconButton } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import {
  useAdminUsersQuery,
  useCreateUserMutation,
  useSetUserStatusMutation,
  useSetUserPasswordMutation,
  AdminUser,
} from '../../api/adminApi';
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
  const createUserMutation = useCreateUserMutation();
  const setStatusMutation = useSetUserStatusMutation();
  const setPasswordMutation = useSetUserPasswordMutation();

  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'ADMIN' | 'MANAGER' | 'USER'>('USER');
  const [error, setError] = useState<string | null>(null);

  const [passwordTargetUser, setPasswordTargetUser] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [snackbar, setSnackbar] = useState<{ visible: boolean; message: string; isError: boolean }>({
    visible: false,
    message: '',
    isError: false,
  });

  // Super Admin accounts are never the audience here — only show the
  // Admin/User accounts being monitored.
  const users = allUsers?.filter((u) => u.role !== 'SUPER_ADMIN');

  const total = users?.length ?? 0;
  const online = users?.filter((u) => u.isOnline).length ?? 0;
  const offline = total - online;

  const resetForm = () => {
    setName('');
    setUsername('');
    setPassword('');
    setRole('USER');
    setError(null);
  };

  const handleCreate = () => {
    setError(null);
    if (!name.trim() || !username.trim() || !password) {
      setError('All fields are required');
      return;
    }
    createUserMutation.mutate(
      { name: name.trim(), username: username.trim(), password, role },
      {
        onSuccess: () => {
          setSnackbar({ visible: true, message: 'User created', isError: false });
          setModalVisible(false);
          resetForm();
        },
        onError: (err: any) => {
          const message = err.response?.data?.error ?? 'Failed to create user';
          setError(message);
        },
      }
    );
  };

  const handleToggleStatus = (user: AdminUser) => {
    const nextStatus = user.status === 'active' ? 'inactive' : 'active';
    const verb = nextStatus === 'active' ? 'Activate' : 'Deactivate';
    Alert.alert(
      `${verb} ${user.name}?`,
      nextStatus === 'inactive' ? 'This account will not be able to log in.' : undefined,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: verb,
          style: nextStatus === 'inactive' ? 'destructive' : 'default',
          onPress: () =>
            setStatusMutation.mutate(
              { id: user.id, status: nextStatus },
              {
                onSuccess: () =>
                  setSnackbar({ visible: true, message: `${user.name} ${nextStatus}`, isError: false }),
                onError: () => setSnackbar({ visible: true, message: 'Failed to update status', isError: true }),
              }
            ),
        },
      ]
    );
  };

  const handleChangePassword = () => {
    if (!passwordTargetUser) return;
    setPasswordError(null);
    if (newPassword.length < 6) {
      setPasswordError('Password must be at least 6 characters');
      return;
    }
    setPasswordMutation.mutate(
      { id: passwordTargetUser.id, password: newPassword },
      {
        onSuccess: () => {
          setSnackbar({ visible: true, message: `Password changed for ${passwordTargetUser.name}`, isError: false });
          setPasswordTargetUser(null);
          setNewPassword('');
        },
        onError: (err: any) => {
          setPasswordError(err.response?.data?.error ?? 'Failed to change password');
        },
      }
    );
  };

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      {currentUser && <Text style={styles.greeting}>Hi, {currentUser.name}</Text>}

      <View style={styles.statsRow}>
        <StatCard label="Total Users" value={total} colors={gradients.accent} />
        <StatCard label="Online" value={online} colors={gradients.up} />
        <StatCard label="Offline" value={offline} colors={gradients.down} />
      </View>

      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.addButtonWrapper}
        onPress={() => {
          resetForm();
          setModalVisible(true);
        }}
      >
        <LinearGradient colors={gradients.accent} style={styles.addButton}>
          <Text style={styles.addButtonText}>+ ADD USER</Text>
        </LinearGradient>
      </TouchableOpacity>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator />
        </View>
      ) : (
        <FlatList
          // iOS native-stack and tab headers are translucent; without this the
          // first row renders underneath them and cannot be scrolled clear.
          contentInsetAdjustmentBehavior="automatic"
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
                  {item.role} · {item.isOnline ? 'Online' : 'Offline'} ·{' '}
                  {item.status === 'active' ? 'Active' : 'Inactive'}
                </Text>
              </View>
              <IconButton
                icon="key-outline"
                iconColor={colors.accent}
                onPress={() => {
                  setPasswordTargetUser(item);
                  setNewPassword('');
                  setPasswordError(null);
                }}
              />
              <Switch
                value={item.status === 'active'}
                onValueChange={() => handleToggleStatus(item)}
                color={colors.accent}
              />
            </View>
          )}
          contentContainerStyle={styles.listContent}
        />
      )}

      <Modal visible={modalVisible} transparent animationType="fade" onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Add User</Text>

            <Text style={styles.label}>Name</Text>
            <TextInput
              mode="outlined"
              value={name}
              onChangeText={setName}
              style={styles.input}
              outlineStyle={styles.inputOutline}
            />

            <Text style={styles.label}>Username</Text>
            <TextInput
              mode="outlined"
              autoCapitalize="none"
              value={username}
              onChangeText={setUsername}
              style={styles.input}
              outlineStyle={styles.inputOutline}
            />

            <Text style={styles.label}>Password</Text>
            <TextInput
              mode="outlined"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              style={styles.input}
              outlineStyle={styles.inputOutline}
            />

            <Text style={styles.label}>Role</Text>
            <View style={styles.roleRow}>
              <TouchableOpacity activeOpacity={0.85} style={styles.roleOptionWrapper} onPress={() => setRole('USER')}>
                {role === 'USER' ? (
                  <LinearGradient colors={gradients.accent} style={styles.roleOption}>
                    <Text style={styles.roleTextActive}>User</Text>
                  </LinearGradient>
                ) : (
                  <View style={[styles.roleOption, styles.roleOptionInactive]}>
                    <Text style={styles.roleTextInactive}>User</Text>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity activeOpacity={0.85} style={styles.roleOptionWrapper} onPress={() => setRole('ADMIN')}>
                {role === 'ADMIN' ? (
                  <LinearGradient colors={gradients.accent} style={styles.roleOption}>
                    <Text style={styles.roleTextActive}>Admin</Text>
                  </LinearGradient>
                ) : (
                  <View style={[styles.roleOption, styles.roleOptionInactive]}>
                    <Text style={styles.roleTextInactive}>Admin</Text>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity activeOpacity={0.85} style={styles.roleOptionWrapper} onPress={() => setRole('MANAGER')}>
                {role === 'MANAGER' ? (
                  <LinearGradient colors={gradients.accent} style={styles.roleOption}>
                    <Text style={styles.roleTextActive}>Manager</Text>
                  </LinearGradient>
                ) : (
                  <View style={[styles.roleOption, styles.roleOptionInactive]}>
                    <Text style={styles.roleTextInactive}>Manager</Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setModalVisible(false)} style={styles.cancelButton}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleCreate}
                disabled={createUserMutation.isPending}
                activeOpacity={0.85}
                style={styles.createButtonWrapper}
              >
                <LinearGradient colors={gradients.accent} style={styles.createButton}>
                  {createUserMutation.isPending ? (
                    <ActivityIndicator color={colors.textPrimary} />
                  ) : (
                    <Text style={styles.createButtonText}>Create</Text>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={passwordTargetUser !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPasswordTargetUser(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Change Password</Text>
            <Text style={styles.label}>{passwordTargetUser?.name} ({passwordTargetUser?.username})</Text>

            <Text style={styles.label}>New Password</Text>
            <TextInput
              mode="outlined"
              secureTextEntry
              value={newPassword}
              onChangeText={setNewPassword}
              style={styles.input}
              outlineStyle={styles.inputOutline}
            />

            {passwordError ? <Text style={styles.error}>{passwordError}</Text> : null}

            <View style={styles.modalActions}>
              <TouchableOpacity onPress={() => setPasswordTargetUser(null)} style={styles.cancelButton}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleChangePassword}
                disabled={setPasswordMutation.isPending}
                activeOpacity={0.85}
                style={styles.createButtonWrapper}
              >
                <LinearGradient colors={gradients.accent} style={styles.createButton}>
                  {setPasswordMutation.isPending ? (
                    <ActivityIndicator color={colors.textPrimary} />
                  ) : (
                    <Text style={styles.createButtonText}>Save</Text>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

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
  addButtonWrapper: { borderRadius: radius.md, overflow: 'hidden', marginBottom: spacing.lg },
  addButton: { paddingVertical: spacing.md, alignItems: 'center', justifyContent: 'center' },
  addButtonText: { color: colors.textPrimary, fontWeight: '700', fontSize: 14, letterSpacing: 1 },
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadow.card,
  },
  modalTitle: { ...typography.title, fontSize: 18, marginBottom: spacing.md },
  label: { ...typography.caption, marginBottom: spacing.sm, marginTop: spacing.sm },
  input: { marginBottom: spacing.xs, backgroundColor: colors.surfaceRaised },
  inputOutline: { borderRadius: radius.sm, borderColor: colors.border },
  roleRow: { flexDirection: 'row', gap: spacing.sm },
  roleOptionWrapper: { flex: 1, borderRadius: radius.sm, overflow: 'hidden' },
  roleOption: { paddingVertical: spacing.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  roleOptionInactive: { backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border },
  roleTextActive: { color: colors.textPrimary, fontWeight: '800', fontSize: 14 },
  roleTextInactive: { color: colors.textMuted, fontWeight: '600', fontSize: 14 },
  error: { color: colors.danger, marginTop: spacing.md },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.md, marginTop: spacing.lg },
  cancelButton: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  cancelText: { color: colors.textMuted, fontWeight: '600' },
  createButtonWrapper: { borderRadius: radius.md, overflow: 'hidden' },
  createButton: { paddingVertical: spacing.md, paddingHorizontal: spacing.xl, alignItems: 'center', justifyContent: 'center' },
  createButtonText: { color: colors.textPrimary, fontWeight: '700' },
});

export default UsersScreen;
