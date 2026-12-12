import type {
  AccountDetailsData,
  ChangeEmailData,
  ChangePasswordInput,
  NotificationSettingsData,
  VetDetailsData,
} from '@vetnexa/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { User } from '../auth/types';
import { CURRENT_USER_KEY } from '../auth/useAuth';

/** Each "My account" form saves through the API and refreshes the signed-in user. */
function useAccountMutation<T>(path: string, method: 'PATCH' | 'PUT') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: T) => api<{ user: User }>(path, { method, body }),
    onSuccess: ({ user }) => queryClient.setQueryData(CURRENT_USER_KEY, user),
  });
}

export const useUpdateDetails = () => useAccountMutation<AccountDetailsData>('/auth/me', 'PATCH');

export const useChangeEmail = () => useAccountMutation<ChangeEmailData>('/auth/me/email', 'PUT');

export const useChangePassword = () =>
  useAccountMutation<ChangePasswordInput>('/auth/me/password', 'PUT');

export const useNotificationSettings = () =>
  useAccountMutation<NotificationSettingsData>('/auth/me/notifications', 'PUT');

export const useUpdateVetDetails = () =>
  useAccountMutation<VetDetailsData>('/auth/me/vet-details', 'PUT');
