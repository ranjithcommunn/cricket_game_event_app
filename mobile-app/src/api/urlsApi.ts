import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../config/api';
import { SavedUrl } from '../types';
import { TypeKey } from '../config/types';

const URLS_QUERY_KEY = ['urls'];

export const useUrlsQuery = () =>
  useQuery({
    queryKey: URLS_QUERY_KEY,
    queryFn: async (): Promise<SavedUrl[]> => {
      const response = await api.get('/urls');
      return response.data.urls;
    },
  });

export const useCreateUrlMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: { type: TypeKey; url: string }): Promise<SavedUrl> => {
      const response = await api.post('/urls', input);
      return response.data.url;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: URLS_QUERY_KEY });
    },
  });
};

export const useUpdateUrlMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, type, url }: { id: string; type: TypeKey; url: string }): Promise<SavedUrl> => {
      const response = await api.put(`/urls/${id}`, { type, url });
      return response.data.url;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: URLS_QUERY_KEY });
    },
  });
};

export const useDeleteUrlMutation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string): Promise<void> => {
      await api.delete(`/urls/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: URLS_QUERY_KEY });
    },
  });
};
