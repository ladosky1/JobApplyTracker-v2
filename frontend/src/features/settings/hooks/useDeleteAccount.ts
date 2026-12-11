import { useMutation } from '@tanstack/react-query';

import { authService } from '../../auth/services/authService';

export const useDeleteAccount = () => {
  return useMutation({
    mutationFn: authService.deleteAccount,
  });
};