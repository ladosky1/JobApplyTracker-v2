import {
  Card,
  SimpleGrid,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  formatMonthLabel,
  formatStatusLabel,
} from "../../dashboard/utils/dashboardFormatters";

import type {
  DashboardApplicationActivity,
  DashboardCategoryBreakdown,
  DashboardStatusCount,
} from "../../dashboard/types/dashboardTypes";

import type {
  GigStatus,
  JobStatus,
} from "../../opportunities/types/opportunityTypes";

interface AnalyticsChartsProps {
  applicationsOverTime: DashboardApplicationActivity[];
  jobStatuses: DashboardStatusCount<JobStatus>[];
  gigStatuses: DashboardStatusCount<GigStatus>[];
  categoryBreakdown: DashboardCategoryBreakdown[];
}

const chartCardStyle = {
  backgroundColor: "var(--mantine-color-dark-7)",
  borderColor: "var(--app-border)",
};

const tooltipStyle = {
  backgroundColor: "var(--mantine-color-dark-7)",
  border: "1px solid var(--app-border)",
  borderRadius: 8,
};

const EmptyChart = ({ message }: { message: string }) => (
  <Text size="sm" c="dimmed" ta="center" py="xl">
    {message}
  </Text>
);

const AnalyticsCharts = ({
  applicationsOverTime,
  jobStatuses,
  gigStatuses,
  categoryBreakdown,
}: AnalyticsChartsProps) => {
  const applicationChartData = [...applicationsOverTime]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map((item) => ({
      month: formatMonthLabel(item.month),
      applications: item.count,
    }));

  const jobStatusData = jobStatuses.map((item) => ({
    status: formatStatusLabel(item.status),
    count: item.count,
  }));

  const gigStatusData = gigStatuses.map((item) => ({
    status: formatStatusLabel(item.status),
    count: item.count,
  }));

  const categoryMap = new Map<
    string,
    { category: string; jobs: number; gigs: number }
  >();

  categoryBreakdown.forEach((item) => {
    const existing = categoryMap.get(item.categoryName) ?? {
      category: item.categoryName,
      jobs: 0,
      gigs: 0,
    };

    if (item.type === "job") {
      existing.jobs += item.count;
    } else {
      existing.gigs += item.count;
    }

    categoryMap.set(item.categoryName, existing);
  });

  const categoryChartData = Array.from(categoryMap.values())
    .sort((a, b) => b.jobs + b.gigs - (a.jobs + a.gigs))
    .slice(0, 8);

  return (
    <>
      <Stack gap="md">
        <div>
          <Title order={4}>Application Trends</Title>
          <Text size="xs" c="dimmed" mt={4}>
            Applications recorded over time.
          </Text>
        </div>

        <Card withBorder radius="lg" padding="lg" style={chartCardStyle}>
          <Stack gap="lg">
            <Title order={5}>Applications over time</Title>

            {applicationChartData.length === 0 ? (
              <EmptyChart message="Application trends will appear here once you start tracking applications." />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart
                  data={applicationChartData}
                  margin={{ top: 8, right: 8, left: -16, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--app-border)"
                    vertical={false}
                  />

                  <XAxis
                    dataKey="month"
                    tick={{
                      fill: "var(--mantine-color-dimmed)",
                      fontSize: 12,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <YAxis
                    allowDecimals={false}
                    tick={{
                      fill: "var(--mantine-color-dimmed)",
                      fontSize: 12,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <Tooltip contentStyle={tooltipStyle} />

                  <Bar
                    dataKey="applications"
                    name="Applications"
                    fill="#38C9BD"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Stack>
        </Card>
      </Stack>

      <Stack gap="md">
        <div>
          <Title order={4}>Opportunity Distribution</Title>
          <Text size="xs" c="dimmed" mt={4}>
            See how your jobs and gigs are distributed across statuses.
          </Text>
        </div>

        <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
          <Card withBorder radius="lg" padding="lg" style={chartCardStyle}>
            <Stack gap="lg">
              <Title order={5}>Job statuses</Title>

              {jobStatusData.length === 0 ? (
                <EmptyChart message="No job status data available yet." />
              ) : (
                <ResponsiveContainer
                  width="100%"
                  height={Math.max(240, jobStatusData.length * 48)}
                >
                  <BarChart
                    data={jobStatusData}
                    layout="vertical"
                    margin={{ top: 4, right: 12, left: 12, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--app-border)"
                      horizontal={false}
                    />

                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{
                        fill: "var(--mantine-color-dimmed)",
                        fontSize: 11,
                      }}
                      axisLine={false}
                      tickLine={false}
                    />

                    <YAxis
                      type="category"
                      dataKey="status"
                      width={90}
                      tick={{
                        fill: "var(--mantine-color-dimmed)",
                        fontSize: 11,
                      }}
                      axisLine={false}
                      tickLine={false}
                    />

                    <Tooltip contentStyle={tooltipStyle} />

                    <Bar
                      dataKey="count"
                      name="Jobs"
                      fill="#38C9BD"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Stack>
          </Card>

          <Card withBorder radius="lg" padding="lg" style={chartCardStyle}>
            <Stack gap="lg">
              <Title order={5}>Gig statuses</Title>

              {gigStatusData.length === 0 ? (
                <EmptyChart message="No gig status data available yet." />
              ) : (
                <ResponsiveContainer
                  width="100%"
                  height={Math.max(240, gigStatusData.length * 48)}
                >
                  <BarChart
                    data={gigStatusData}
                    layout="vertical"
                    margin={{ top: 4, right: 12, left: 12, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--app-border)"
                      horizontal={false}
                    />

                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{
                        fill: "var(--mantine-color-dimmed)",
                        fontSize: 11,
                      }}
                      axisLine={false}
                      tickLine={false}
                    />

                    <YAxis
                      type="category"
                      dataKey="status"
                      width={100}
                      tick={{
                        fill: "var(--mantine-color-dimmed)",
                        fontSize: 11,
                      }}
                      axisLine={false}
                      tickLine={false}
                    />

                    <Tooltip contentStyle={tooltipStyle} />

                    <Bar
                      dataKey="count"
                      name="Gigs"
                      fill="#F5A742"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Stack>
          </Card>
        </SimpleGrid>
      </Stack>

      <Stack gap="md">
        <div>
          <Title order={4}>Category Insights</Title>
          <Text size="xs" c="dimmed" mt={4}>
            Your most-used opportunity categories.
          </Text>
        </div>

        <Card withBorder radius="lg" padding="lg" style={chartCardStyle}>
          <Stack gap="lg">
            <Title order={5}>Opportunities by category</Title>

            {categoryChartData.length === 0 ? (
              <EmptyChart message="Category insights will appear here once you add opportunities." />
            ) : (
              <ResponsiveContainer
                width="100%"
                height={Math.max(280, categoryChartData.length * 52)}
              >
                <BarChart
                  data={categoryChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 12, left: 12, bottom: 4 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke="var(--app-border)"
                    horizontal={false}
                  />

                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{
                      fill: "var(--mantine-color-dimmed)",
                      fontSize: 11,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <YAxis
                    type="category"
                    dataKey="category"
                    width={110}
                    tick={{
                      fill: "var(--mantine-color-dimmed)",
                      fontSize: 11,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend />

                  <Bar
                    dataKey="jobs"
                    name="Jobs"
                    stackId="category"
                    fill="#38C9BD"
                  />

                  <Bar
                    dataKey="gigs"
                    name="Gigs"
                    stackId="category"
                    fill="#F5A742"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Stack>
        </Card>
      </Stack>
    </>
  );
};

export default AnalyticsCharts;