import { useState } from 'react';
import axios from 'axios';

import {
  Alert,
  Button,
  Card,
  Container,
  Divider,
  PasswordInput,
  Stack,
  Text,
  Title,
} from '@mantine/core';

import {
  IconAlertCircle,
  IconCheck,
  IconLock,
  IconUser,
} from '@tabler/icons-react';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../../auth/context/useAuth';
import { authService } from '../../auth/services/authService';

import {
  changePasswordSchema,
  type ChangePasswordFormValues,
} from '../../auth/schemas/authSchema';

const getErrorMessage = (error: unknown): string => {
  if (axios.isAxiosError<{ message?: string }>(error)) {
    return (
      error.response?.data?.message ??
      'Unable to change your password. Please try again.'
    );
  }

  return 'Something went wrong. Please try again.';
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
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
      setErrorMessage(getErrorMessage(error));
    },
  });

  const onSubmit = (values: ChangePasswordFormValues) => {
    setErrorMessage(null);
    changePasswordMutation.mutate(values);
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

            <Stack gap="xs">
              <Text size="xs" c="dimmed" fw={600}>
                FULL NAME
              </Text>
              <Text fw={500}>{user?.name ?? '—'}</Text>
            </Stack>

            <Stack gap="xs">
              <Text size="xs" c="dimmed" fw={600}>
                EMAIL ADDRESS
              </Text>
              <Text fw={500}>{user?.email ?? '—'}</Text>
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
          </Stack>
        </Card>
      </Stack>
    </Container>
  );
};

export default SettingsPage;
