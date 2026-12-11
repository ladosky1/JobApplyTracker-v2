import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { sessionService } from '../services/sessionService';

export const sessionKeys = {
  all: ['sessions'] as const,
  lists: () => [...sessionKeys.all, 'list'] as const,
};

export const useSessions = () => {
  return useQuery({
    queryKey: sessionKeys.lists(),
    queryFn: sessionService.getSessions,
  });
};

export const useRevokeSession = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: sessionService.revokeSession,
    onSuccess: () => {
      return queryClient.invalidateQueries({
        queryKey: sessionKeys.all,
      });
    },
  });
};

export const useRevokeAllSessions = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: sessionService.revokeAllSessions,
    onSuccess: () => {
      return queryClient.invalidateQueries({
        queryKey: sessionKeys.all,
      });
    },
  });
};
