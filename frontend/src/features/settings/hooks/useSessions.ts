import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { sessionService } from '../services/sessionService';

export const sessionKeys = {
  all: (userId: string) => ['sessions', userId] as const,
  lists: (userId: string) => [...sessionKeys.all(userId), 'list'] as const,
};

export const useSessions = (userId: string | undefined) => {
  return useQuery({
    queryKey: userId
      ? sessionKeys.lists(userId)
      : ['sessions', 'disabled'],
    queryFn: sessionService.getSessions,
    enabled: Boolean(userId),
  });
};

interface RevokeSessionVariables {
  sessionId: string;
  isCurrent: boolean;
}

export const useRevokeSession = (userId: string | undefined) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sessionId }: RevokeSessionVariables) =>
      sessionService.revokeSession(sessionId),

    onSuccess: (_data, variables) => {
      if (!variables.isCurrent && userId) {
        return queryClient.invalidateQueries({
          queryKey: sessionKeys.all(userId),
        });
      }
    },
  });
};

export const useRevokeAllSessions = () => {
  return useMutation({
    mutationFn: sessionService.revokeAllSessions,
  });
};
