import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../config/api';
import { UserRole } from '../types';

export interface AdminUser {
  id: string;
  name: string;
  username: string;
  role: UserRole;
  status: 'active' | 'inactive';
  createdAt: string;
  isOnline: boolean;
}

export interface AdminLogEntry {
  id?: string;
  type: 'ACTIVITY' | 'SIGNAL';
  action: string;
  username: string;
  meta: Record<string, unknown>;
  result?: 'win' | 'loss' | 'pending';
  timestamp: string;
}

// Polls every 5s so the online dot and log feed stay live without manual refresh.
export const useAdminUsersQuery = () =>
  useQuery({
    queryKey: ['admin', 'users'],
    queryFn: async (): Promise<AdminUser[]> => {
      const response = await api.get('/admin/users');
      return response.data.users;
    },
    refetchInterval: 5000,
  });

export const useAdminLogsQuery = () =>
  useQuery({
    queryKey: ['admin', 'logs'],
    queryFn: async (): Promise<AdminLogEntry[]> => {
      const response = await api.get('/admin/logs');
      return response.data.logs;
    },
    refetchInterval: 5000,
  });

export const useCreateUserMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string;
      username: string;
      password: string;
      role: 'ADMIN' | 'MANAGER' | 'USER';
    }): Promise<AdminUser> => {
      const response = await api.post('/admin/users', input);
      return response.data.user;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
};

export const useSetUserStatusMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'active' | 'inactive' }): Promise<AdminUser> => {
      const response = await api.patch(`/admin/users/${id}/status`, { status });
      return response.data.user;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
};

export const useSetUserPasswordMutation = () => {
  return useMutation({
    mutationFn: async ({ id, password }: { id: string; password: string }): Promise<void> => {
      await api.patch(`/admin/users/${id}/password`, { password });
    },
  });
};

export const useClearActivityLogsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<void> => {
      await api.delete('/admin/logs/activity');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'logs'] }),
  });
};

export const useClearSignalLogsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<void> => {
      await api.delete('/admin/logs/signals');
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'logs'] }),
  });
};

export const useMarkSignalResultMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, result }: { id: string; result: 'win' | 'loss' }): Promise<void> => {
      await api.patch(`/admin/signals/${id}/result`, { result });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'logs'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'bet-stats'] });
    },
  });
};

export interface UserBetStat {
  userId: string;
  username: string;
  name: string;
  defaultStake: number;
  totalBets: number;
  upBets: number;
  downBets: number;
  wins: number;
  losses: number;
  pending: number;
  totalStaked: number;
  lastBet: string | null;
}

export const useBetStatsQuery = () =>
  useQuery({
    queryKey: ['admin', 'bet-stats'],
    queryFn: async (): Promise<UserBetStat[]> => {
      const response = await api.get('/admin/bet-stats');
      return response.data.stats;
    },
    refetchInterval: 10000,
  });
