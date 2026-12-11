import { useEffect, useState } from 'react';
import axios from 'axios';

import {
  Alert,
  Button,
  Card,
  Container,
  Divider,
  PasswordInput,
  TextInput,
  Stack,
  Text,
  Title,
} from '@mantine/core';

import {
  IconAlertCircle,
  IconCheck,
  IconLock,
  IconUser,
  IconMail,
} from '@tabler/icons-react';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../../auth/context/useAuth';
import { authService } from '../../auth/services/authService';
import { 
  useSessions, 
  useRevokeSession, 
  useRevokeAllSessions 
} from '../hooks/useSessions';
import { useDeleteAccount } from '../hooks/useDeleteAccount';

import {
  changePasswordSchema,
  updateNameSchema,
  requestEmailChangeSchema,
  verifyEmailChangeSchema,
  type ChangePasswordFormValues,
  type UpdateNameFormValues,
  type RequestEmailChangeFormValues,
  type VerifyEmailChangeFormValues,
} from '../../auth/schemas/authSchema';

const getErrorMessage = (
  error: unknown,
  fallback = 'Something went wrong. Please try again.',
): string => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return error.response?.data?.message ?? fallback;
  }

  return fallback;
};

const formatAccountDate = (date: string): string => {
  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return '—';
  }

  return parsedDate.toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

const SettingsPage = () => {
  const { user, logout, updateUser, clearAuth } = useAuth();
  const navigate = useNavigate();
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSuccess, setNameSuccess] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSuccess, setEmailSuccess] = useState<string | null>(null);
  const [isEmailVerificationPending, setIsEmailVerificationPending] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteAccountError, setDeleteAccountError] = useState<string | null>(null);

  const deleteAccountMutation = useDeleteAccount();

  const handleDeleteAccount = () => {
    setDeleteAccountError(null);

    if (!deletePassword.trim()) {
      setDeleteAccountError('Enter your current password to continue.');
      return;
    }

    const confirmed = window.confirm(
      'This action is permanent. Your account, opportunities, categories, and active sessions will be deleted. Are you sure you want to continue?',
    );

    if (!confirmed) return;

    deleteAccountMutation.mutate(
      { currentPassword: deletePassword },
      {
        onSuccess: () => {
          clearAuth();
          navigate('/login', { replace: true });
        },
        onError: (error: unknown) => {
          setDeleteAccountError(
            getErrorMessage(error, 'Unable to delete your account. Please try again.'),
          );
        },
      },
    );
  };

  const {
    register: registerName,
    handleSubmit: handleNameSubmit,
    reset: resetNameForm,
    formState: { errors: nameErrors },
  } = useForm<UpdateNameFormValues>({
    resolver: zodResolver(updateNameSchema),
    defaultValues: {
      name: user?.name ?? '',
    },
  });

  useEffect(() => {
    resetNameForm({ name: user?.name ?? '' });
  }, [user?.name, resetNameForm]);

  const updateNameMutation = useMutation({
    mutationFn: (values: UpdateNameFormValues) =>
      authService.updateName(values),

    onSuccess: (updatedUser) => {
      updateUser(updatedUser);
      resetNameForm({ name: updatedUser.name });
      setNameError(null);
      setNameSuccess('Display name updated.');
    },

    onError: (error: unknown) => {
      setNameSuccess(null);
      setNameError(getErrorMessage(error));
    },
  });

  const onNameSubmit = (values: UpdateNameFormValues) => {
    setNameError(null);
    setNameSuccess(null);
    updateNameMutation.mutate(values);
  };

  const {
    register: registerEmail,
    handleSubmit: handleEmailSubmit,
    reset: resetEmailForm,
    formState: { errors: emailErrors },
  } = useForm<RequestEmailChangeFormValues>({
    resolver: zodResolver(requestEmailChangeSchema),
    defaultValues: {
      newEmail: '',
    },
  });

  const {
    register: registerEmailCode,
    handleSubmit: handleEmailCodeSubmit,
    reset: resetEmailCodeForm,
    formState: { errors: emailCodeErrors },
  } = useForm<VerifyEmailChangeFormValues>({
    resolver: zodResolver(verifyEmailChangeSchema),
    defaultValues: {
      code: '',
    },
  });

  const requestEmailChangeMutation = useMutation({
    mutationFn: (values: RequestEmailChangeFormValues) =>
      authService.requestEmailChange(values),

    onSuccess: (response) => {
      setEmailError(null);
      setEmailSuccess(response.message);
      setIsEmailVerificationPending(true);
      resetEmailCodeForm();
    },

    onError: (error: unknown) => {
      setEmailSuccess(null);
      setEmailError(getErrorMessage(error));
    },
  });

  const verifyEmailChangeMutation = useMutation({
    mutationFn: async (values: VerifyEmailChangeFormValues) => {
      await authService.verifyEmailChange(values);

      // The verification endpoint returns a message, not the updated user.
      return authService.getCurrentUser();
    },

    onSuccess: (updatedUser) => {
      updateUser(updatedUser);

      setEmailError(null);
      setEmailSuccess('Email address updated successfully.');
      setIsEmailVerificationPending(false);

      resetEmailForm();
      resetEmailCodeForm();
    },

    onError: (error: unknown) => {
      setEmailSuccess(null);
      setEmailError(getErrorMessage(error));
    },
  });

  const onEmailSubmit = (values: RequestEmailChangeFormValues) => {
    setEmailError(null);
    setEmailSuccess(null);
    requestEmailChangeMutation.mutate(values);
  };

  const onEmailCodeSubmit = (values: VerifyEmailChangeFormValues) => {
    setEmailError(null);
    setEmailSuccess(null);
    verifyEmailChangeMutation.mutate(values);
  };

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: ({
      currentPassword,
      newPassword,
    }: ChangePasswordFormValues) =>
      authService.changePassword({
        currentPassword,
        newPassword,
      }),

    onSuccess: async () => {
      try {
        await logout();
      } finally {
        navigate('/login', { replace: true });
      }
    },

    onError: (error: unknown) => {
      setErrorMessage(getErrorMessage(error, "Unable to change password. Please try again."));
    },
  });

  const onSubmit = (values: ChangePasswordFormValues) => {
    setErrorMessage(null);
    changePasswordMutation.mutate(values);
  };

  const { 
    data: sessionsData, 
    isLoading: 
    isSessionsLoading, 
    isError: isSessionsError 
  } = useSessions(user?.id);

  const revokeSessionMutation = useRevokeSession(user?.id);
  const revokeAllSessionsMutation = useRevokeAllSessions();

  const sessionMutationError =
    revokeSessionMutation.isError || revokeAllSessionsMutation.isError
      ? getErrorMessage(
          revokeSessionMutation.error ?? revokeAllSessionsMutation.error,
          'Unable to update active sessions. Please try again.',
        )
      : null;

  const handleRevokeSession = (sessionId: string, isCurrent: boolean) => {
    revokeSessionMutation.mutate({ sessionId, isCurrent }, {
      onSuccess: () => {
        if (isCurrent) {
          clearAuth();
          navigate('/login', { replace: true });
        }
      },
    });
  };

  const handleRevokeAllSessions = () => {
    const confirmed = window.confirm(
      'Are you sure you want to revoke all active sessions? This will sign you out on this device and all other devices.',
    );

    if (!confirmed) return;

    revokeAllSessionsMutation.mutate(undefined, {
      onSuccess: () => {
        clearAuth();
        navigate('/login', { replace: true });
      },
    });
  };

  return (
    <Container size="lg" py="md">
      <Stack gap="xl">
        <Stack gap={4}>
          <Title order={2}>Settings</Title>
          <Text c="dimmed" size="sm">
            Manage your account and security preferences.
          </Text>
        </Stack>

        {/* Account information */}
        <Card withBorder radius="md" p="lg">
          <Stack gap="md">
            <Stack gap={4}>
              <Title order={4}>
                <IconUser
                  size={19}
                  style={{ verticalAlign: 'middle', marginRight: 8 }}
                />
                Account information
              </Title>

              <Text size="sm" c="dimmed">
                Your registered account details.
              </Text>
            </Stack>

            <Divider />

            <form onSubmit={handleNameSubmit(onNameSubmit)}>
            <Stack gap="sm">
              <TextInput
                label="Display name"
                placeholder="Enter your display name"
                autoComplete="name"
                maxLength={80}
                {...registerName('name')}
                error={nameErrors.name?.message}
              />

              {nameError && (
                <Alert
                  icon={<IconAlertCircle size={18} />}
                  color="red"
                  variant="light"
                  radius="md"
                >
                  {nameError}
                </Alert>
              )}

              {nameSuccess && (
                <Alert
                  icon={<IconCheck size={18} />}
                  color="green"
                  variant="light"
                  radius="md"
                >
                  {nameSuccess}
                </Alert>
              )}

              <Button
                type="submit"
                color="brand"
                loading={updateNameMutation.isPending}
                disabled={updateNameMutation.isPending}
              >
                Save display name
              </Button>
            </Stack>
          </form>

            <Stack gap="md">
            <Stack gap="xs">
              <Text size="xs" c="dimmed" fw={600}>
                CURRENT EMAIL ADDRESS
              </Text>
              <Text fw={500}>{user?.email ?? '—'}</Text>
            </Stack>

            <Divider />

            <Stack gap={4}>
              <Text fw={500} size="sm">
                Change email address
              </Text>
              <Text size="xs" c="dimmed">
                A verification code will be sent to your new email address.
              </Text>
            </Stack>

            {emailError && (
              <Alert
                icon={<IconAlertCircle size={18} />}
                color="red"
                variant="light"
                radius="md"
              >
                {emailError}
              </Alert>
            )}

            {emailSuccess && (
              <Alert
                icon={<IconCheck size={18} />}
                color="green"
                variant="light"
                radius="md"
              >
                {emailSuccess}
              </Alert>
            )}

            {!isEmailVerificationPending ? (
              <form onSubmit={handleEmailSubmit(onEmailSubmit)}>
                <Stack gap="sm">
                  <TextInput
                    label="New email address"
                    placeholder="Enter your new email"
                    type="email"
                    autoComplete="email"
                    {...registerEmail('newEmail')}
                    error={emailErrors.newEmail?.message}
                  />

                  <Button
                    type="submit"
                    color="brand"
                    leftSection={<IconMail size={16} />}
                    loading={requestEmailChangeMutation.isPending}
                    disabled={requestEmailChangeMutation.isPending}
                  >
                    Send verification code
                  </Button>
                </Stack>
              </form>
            ) : (
              <form onSubmit={handleEmailCodeSubmit(onEmailCodeSubmit)}>
                <Stack gap="sm">
                  <TextInput
                    label="Verification code"
                    placeholder="Enter your 6-digit code"
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    {...registerEmailCode('code')}
                    error={emailCodeErrors.code?.message}
                  />

                  <Button
                    type="submit"
                    color="brand"
                    loading={verifyEmailChangeMutation.isPending}
                    disabled={verifyEmailChangeMutation.isPending}>
                    Verify new email
                  </Button>
                </Stack>
              </form>
            )}
          </Stack>

            <Stack gap="xs">
              <Text size="xs" c="dimmed" fw={600}>
                MEMBER SINCE
              </Text>
              <Text fw={500}>
                {user?.createdAt
                  ? formatAccountDate(user.createdAt)
                  : '—'}
              </Text>
            </Stack>
          </Stack>
        </Card>

        {/* Password and security */}
        <Card withBorder radius="md" p="lg">
          <Stack gap="md">
            <Stack gap={4}>
              <Title order={4}>
                <IconLock
                  size={19}
                  style={{ verticalAlign: 'middle', marginRight: 8 }}
                />
                Password and security
              </Title>

              <Text size="sm" c="dimmed">
                Update your password to keep your account secure.
              </Text>
            </Stack>

            <Divider />

            {errorMessage && (
              <Alert
                icon={<IconAlertCircle size={18} />}
                color="red"
                variant="light"
                radius="md"
              >
                {errorMessage}
              </Alert>
            )}

            <form onSubmit={handleSubmit(onSubmit)}>
              <Stack gap="md">
                <PasswordInput
                  label="Current password"
                  placeholder="Enter your current password"
                  autoComplete="current-password"
                  {...register('currentPassword')}
                  error={errors.currentPassword?.message}
                />

                <PasswordInput
                  label="New password"
                  placeholder="Enter your new password"
                  autoComplete="new-password"
                  {...register('newPassword')}
                  error={errors.newPassword?.message}
                />

                <PasswordInput
                  label="Confirm new password"
                  placeholder="Confirm your new password"
                  autoComplete="new-password"
                  {...register('confirmPassword')}
                  error={errors.confirmPassword?.message}
                />

                <Button
                  type="submit"
                  color="brand"
                  leftSection={<IconCheck size={16} />}
                  loading={changePasswordMutation.isPending}
                  disabled={changePasswordMutation.isPending}
                >
                  Update password
                </Button>
              </Stack>
            </form>

            <Text size="xs" c="dimmed">
              Changing your password will sign you out of all active
              sessions. You will need to sign in again using your new
              password.
            </Text>

            <Card withBorder radius="md" p="lg">
              <Stack gap="md">
                <Title order={4}>Active sessions</Title>
                <Text size="sm" c="dimmed">
                  Manage devices currently signed in to your account.
                </Text>

                <Divider />

                {sessionMutationError && (
                  <Alert
                    icon={<IconAlertCircle size={18} />}
                    color="red"
                    variant="light"
                  >
                    {sessionMutationError}
                  </Alert>
                )}

                {isSessionsLoading && (
                  <Text size="sm" c="dimmed">Loading active sessions...</Text>
                )}

                {isSessionsError && (
                  <Alert color="red" variant="light">
                    Unable to load your active sessions. Please try again.
                  </Alert>
                )}

                {!isSessionsLoading && !isSessionsError &&
                  sessionsData?.sessions.map((session) => (
                    <Stack key={session.id} gap="xs">
                      <Text fw={600}>
                        {session.isCurrent ? 'This device (Current session)' : 'Other Session'}
                      </Text>

                      <Text size="xs" c="dimmed">
                        Started: {formatAccountDate(session.createdAt)}
                      </Text>

                      <Text size="xs" c="dimmed">
                        Expires: {formatAccountDate(session.expiresAt)}
                      </Text>

                      <Button
                        color="red"
                        variant="light"
                        size="xs"
                        disabled={revokeSessionMutation.isPending}
                        loading={
                          revokeSessionMutation.isPending &&
                          revokeSessionMutation.variables?.sessionId === session.id
                        }
                        onClick={() =>
                          handleRevokeSession(session.id, session.isCurrent)
                        }
                      >
                        Revoke session
                      </Button>

                      <Divider />
                    </Stack>
                  ))}

                {!isSessionsLoading && !isSessionsError &&
                  sessionsData?.sessions.length === 0 && (
                    <Text size="sm" c="dimmed">No active sessions found.</Text>
                  )}

                <Button
                  color="red"
                  variant="outline"
                  disabled={
                    revokeAllSessionsMutation.isPending ||
                    !sessionsData?.sessions.length
                  }
                  loading={revokeAllSessionsMutation.isPending}
                  onClick={handleRevokeAllSessions}
                >
                  Revoke all sessions
                </Button>
              </Stack>
            </Card>

          </Stack>

                  {/* Account deletion */}
        <Card withBorder radius="md" p="lg">
          <Stack gap="md">
            <Title order={4} c="red">
              Delete account
            </Title>

            <Text size="sm" c="dimmed">
              Permanently delete your account and associated data.
              This action cannot be undone.
            </Text>

            <Divider />

            {deleteAccountError && (
              <Alert
                icon={<IconAlertCircle size={18} />}
                color="red"
                variant="light"
              >
                {deleteAccountError}
              </Alert>
            )}

            <PasswordInput
              label="Current password"
              placeholder="Enter your current password"
              autoComplete="current-password"
              value={deletePassword}
              onChange={(event) => setDeletePassword(event.currentTarget.value)}
              disabled={deleteAccountMutation.isPending}
            />

            <Button
              color="red"
              variant="filled"
              loading={deleteAccountMutation.isPending}
              disabled={
                deleteAccountMutation.isPending || !deletePassword.trim()
              }
              onClick={handleDeleteAccount}
            >
              Permanently delete account
            </Button>
          </Stack>
        </Card>
        </Card>
      </Stack>
    </Container>
  );
};

export default SettingsPage;
