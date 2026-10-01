import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../config/api';
import { UserSettings } from '../types';

const SETTINGS_QUERY_KEY = ['settings'];

export const useSettingsQuery = () =>
  useQuery({
    queryKey: SETTINGS_QUERY_KEY,
    queryFn: async (): Promise<UserSettings> => {
      const response = await api.get('/settings');
      return response.data.settings;
    },
  });

export const useUpdateSettingsMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (settings: UserSettings): Promise<UserSettings> => {
      const response = await api.put('/settings', settings);
      return response.data.settings;
    },
    onSuccess: (settings) => {
      queryClient.setQueryData(SETTINGS_QUERY_KEY, settings);
    },
  });
};
