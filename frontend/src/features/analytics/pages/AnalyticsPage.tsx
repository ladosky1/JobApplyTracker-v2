import {
  Alert,
  Button,
  Card,
  Center,
  Container,
  Group,
  Loader,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import {
  IconAlertCircle,
  IconChartLine,
  IconCircleCheck,
  IconRefresh,
} from "@tabler/icons-react";

import { useDashboard } from "../../dashboard/hooks/useDashboard";
import {
  formatMetricValue,
  formatPercentage,
} from "../../dashboard/utils/dashboardFormatters";

import AnalyticsCharts from "../components/AnalyticsCharts";

const AnalyticsPage = () => {
  const {
    data: dashboard,
    isPending,
    isError,
    error,
    refetch,
    isFetching,
  } = useDashboard();

  if (isPending) {
    return (
      <Center mih={300}>
        <Stack align="center" gap="sm">
          <Loader color="brand" size="lg" />
          <Text size="sm" c="dimmed">
            Loading your analytics...
          </Text>
        </Stack>
      </Center>
    );
  }

  if (isError) {
    return (
      <Container size="xl" py="xl">
        <Alert
          icon={<IconAlertCircle size={18} />}
          title="Unable to load analytics"
          color="red"
          variant="light"
        >
          <Stack gap="sm">
            <Text size="sm">
              {error instanceof Error
                ? error.message
                : "Something went wrong while fetching your analytics."}
            </Text>

            <Button
              variant="light"
              color="red"
              leftSection={<IconRefresh size={16} />}
              loading={isFetching}
              onClick={() => refetch()}
              w="fit-content"
            >
              Try again
            </Button>
          </Stack>
        </Alert>
      </Container>
    );
  }

  if (!dashboard) {
    return null;
  }

  const { performance } = dashboard;

  return (
    <Container size="xl" py="lg">
      <Stack gap="xl">
        <Group justify="space-between" align="center">
          <Stack gap={4}>
            <Text size="sm" c="dimmed">
              Understand your progress
            </Text>

            <Title order={2}>Analytics</Title>

            <Text size="sm" c="dimmed">
              Insights into your applications, jobs, and gigs.
            </Text>
          </Stack>

          <Button
            variant="light"
            color="brand"
            leftSection={<IconRefresh size={16} />}
            loading={isFetching}
            onClick={() => refetch()}
          >
            Refresh
          </Button>
        </Group>

        <Stack gap="md">
          <div>
            <Title order={4}>Performance</Title>
            <Text size="xs" c="dimmed" mt={4}>
              Your outcomes across job applications and gigs.
            </Text>
          </div>

          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
            <Card
              withBorder
              radius="lg"
              padding="lg"
              style={{
                backgroundColor: "var(--mantine-color-dark-7)",
                borderColor: "var(--app-border)",
              }}
            >
              <Group justify="space-between" align="flex-start">
                <Stack gap={4}>
                  <Text size="sm" c="dimmed" fw={500}>
                    Application Success Rate
                  </Text>

                  <Title order={2} c="white">
                    {formatPercentage(performance.applicationSuccess.rate)}
                  </Title>

                  <Text size="xs" c="dimmed">
                    {formatMetricValue(
                      performance.applicationSuccess.accepted,
                    )}{" "}
                    accepted out of{" "}
                    {formatMetricValue(
                      performance.applicationSuccess.decided,
                    )}{" "}
                    decided applications
                  </Text>
                </Stack>

                <IconChartLine
                  size={24}
                  color="var(--mantine-color-teal-4)"
                />
              </Group>
            </Card>

            <Card
              withBorder
              radius="lg"
              padding="lg"
              style={{
                backgroundColor: "var(--mantine-color-dark-7)",
                borderColor: "var(--app-border)",
              }}
            >
              <Group justify="space-between" align="flex-start">
                <Stack gap={4}>
                  <Text size="sm" c="dimmed" fw={500}>
                    Gig Completion Rate
                  </Text>

                  <Title order={2} c="white">
                    {formatPercentage(performance.gigCompletion.rate)}
                  </Title>

                  <Text size="xs" c="dimmed">
                    {formatMetricValue(
                      performance.gigCompletion.completed,
                    )}{" "}
                    completed out of{" "}
                    {formatMetricValue(
                      performance.gigCompletion.finalized,
                    )}{" "}
                    finalized gigs
                  </Text>
                </Stack>

                <IconCircleCheck
                  size={24}
                  color="var(--mantine-color-green-4)"
                />
              </Group>
            </Card>
          </SimpleGrid>
        </Stack>

        <AnalyticsCharts
          applicationsOverTime={dashboard.applicationsOverTime}
          jobStatuses={dashboard.jobStatuses}
          gigStatuses={dashboard.gigStatuses}
          categoryBreakdown={dashboard.categoryBreakdown}
        />
      </Stack>
    </Container>
  );
};

export default AnalyticsPage;