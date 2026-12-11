import {apiClient} from '../../../services/api/apiClient';
import type { MessageResponse } from '../../auth/types/auth.types';
import type { AuthSessionsResponse } from '../../auth/types/auth.types';

export const sessionService = {
  async getSessions(): Promise<AuthSessionsResponse> {
    const { data } = await apiClient.get<AuthSessionsResponse>(
      '/auth/sessions',
    );

    return data;
  },

  async revokeSession(sessionId: string): Promise<MessageResponse> {
    const { data } = await apiClient.delete<MessageResponse>(
      `/auth/sessions/${sessionId}`,
    );

    return data;
  },

  async revokeAllSessions(): Promise<MessageResponse> {
    const { data } = await apiClient.delete<MessageResponse>(
      '/auth/sessions',
    );

    return data;
  },
};