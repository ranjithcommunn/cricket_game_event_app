import { useQuery } from '@tanstack/react-query';
import { api } from '../config/api';

export interface ManagerUser {
  id: string;
  name: string;
  username: string;
  siteCount: number;
  activeSiteUrls: string[];
}

export interface ManagerDashboard {
  users: ManagerUser[];
  totalOnline: number;
}

export const useManagerDashboardQuery = () =>
  useQuery<ManagerDashboard>({
    queryKey: ['manager-dashboard'],
    queryFn: async () => {
      const res = await api.get('/manager/dashboard');
      return res.data;
    },
    refetchInterval: 10000,
  });
