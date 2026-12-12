import { useState } from "react";
import {
  Alert,
  Badge,
  Card,
  Center,
  Group,
  Loader,
  Pagination,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import {
  IconAlertCircle,
  IconBell,
  IconCalendar,
  IconSearch,
} from "@tabler/icons-react";
import { useSearchParams } from "react-router-dom";

import { useReminders } from "../../opportunities/hooks/useReminders";
import OpportunityDetailsModal from "../components/OpportunityDetailsModal";

import type {
  OpportunityType,
  ReminderStatus,
} from "../../opportunities/types/opportunityTypes";

const PAGE_SIZE = 10;

const REMINDER_TABS: {
  value: ReminderStatus;
  label: string;
}[] = [
  { value: "upcoming", label: "Upcoming" },
  { value: "due", label: "Due today" },
  { value: "overdue", label: "Overdue" },
  { value: "sent", label: "Sent" },
];

const TYPE_OPTIONS = [
  { value: "job", label: "Jobs" },
  { value: "gig", label: "Gigs" },
];

const formatDateTime = (date: string | null | undefined) => {
  if (!date) return "Date unavailable";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Date unavailable";
  }

  return parsedDate.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

const RemindersPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedOpportunityId, setSelectedOpportunityId] = useState<string | null>(null);

  const requestedStatus = searchParams.get("status");

  const activeStatus: ReminderStatus = REMINDER_TABS.some(
    (tab) => tab.value === requestedStatus,
  )
    ? (requestedStatus as ReminderStatus)
    : "upcoming";

  const requestedType = searchParams.get("type");

  const activeType: OpportunityType | null =
    requestedType === "job" || requestedType === "gig"
      ? requestedType
      : null;

  const searchValue = searchParams.get("search") ?? "";
  const [debouncedSearch] = useDebouncedValue(searchValue, 350);

  const requestedPage = Number(searchParams.get("page"));

  const activePage =
    Number.isInteger(requestedPage) && requestedPage > 0
      ? requestedPage
      : 1;

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
  } = useReminders({
    status: activeStatus,
    ...(activeType ? { type: activeType } : {}),
    ...(debouncedSearch.trim()
      ? { search: debouncedSearch.trim() }
      : {}),
    page: activePage,
    limit: PAGE_SIZE,
  });

  const updateParams = (
    updates: Record<string, string | null>,
  ) => {
    const nextParams = new URLSearchParams(searchParams);

    Object.entries(updates).forEach(([key, value]) => {
      if (value) {
        nextParams.set(key, value);
      } else {
        nextParams.delete(key);
      }
    });

    setSearchParams(nextParams, { replace: true });
  };

  const handleStatusChange = (value: string | null) => {
    if (!value) return;

    updateParams({
      status: value === "upcoming" ? null : value,
      page: null,
    });
  };

  const handleTypeChange = (value: string | null) => {
    updateParams({
      type: value,
      page: null,
    });
  };

  const handleSearchChange = (value: string) => {
    updateParams({
      search: value.trim() ? value : null,
      page: null,
    });
  };

  const handlePageChange = (page: number) => {
    updateParams({
      page: page === 1 ? null : String(page),
    });
  };

  return (
    <>
    <Stack gap="lg">
      <Stack gap={4}>
        <Title order={2}>Reminders</Title>

        <Text size="sm" c="dimmed">
          Keep track of your upcoming follow-ups and reminder emails.
        </Text>
      </Stack>

      <Tabs value={activeStatus} onChange={handleStatusChange}>
        <Tabs.List>
          {REMINDER_TABS.map((tab) => (
            <Tabs.Tab key={tab.value} value={tab.value}>
              {tab.label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs>

      <Stack gap="sm">
        <TextInput
          placeholder="Search by title or organization..."
          leftSection={<IconSearch size={16} />}
          value={searchValue}
          onChange={(event) =>
            handleSearchChange(event.currentTarget.value)
          }
        />

        <Select
          placeholder="All opportunity types"
          clearable
          value={activeType}
          onChange={handleTypeChange}
          data={TYPE_OPTIONS}
        />
      </Stack>

      {isLoading && (
        <Center py="xl">
          <Loader color="brand" />
        </Center>
      )}

      {isError && (
        <Alert
          icon={<IconAlertCircle size={18} />}
          title="Unable to load reminders"
          color="red"
        >
          <Stack gap="sm">
            <Text size="sm">
              {error instanceof Error
                ? error.message
                : "Something went wrong while fetching reminders."}
            </Text>

            <Text
              size="sm"
              fw={600}
              c="red"
              style={{ cursor: "pointer" }}
              onClick={() => void refetch()}
            >
              Try again
            </Text>
          </Stack>
        </Alert>
      )}

      {!isLoading && !isError && data && (
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            {data.pagination.total}{" "}
            {data.pagination.total === 1 ? "reminder" : "reminders"}
          </Text>

          {data.reminders.length === 0 ? (
            <Center py={60}>
              <Stack align="center" gap="sm">
                <IconBell size={36} stroke={1.5} />

                <Title order={4}>No reminders found</Title>

                <Text size="sm" c="dimmed" ta="center">
                  {activeStatus === "upcoming"
                    ? "You don't have any upcoming follow-ups."
                    : `There are no ${activeStatus} reminders matching your filters.`}
                </Text>
              </Stack>
            </Center>
          ) : (
            <>
              <Stack gap="sm">
                {data.reminders.map((reminder) => (
                  <Card
                    key={reminder._id}
                    withBorder
                    radius="md"
                    padding="lg"
                    tabIndex={0}
                    role="button"
                    aria-label={`View details for ${reminder.title}`}
                    style={{ cursor: "pointer" }}
                    onClick={() => setSelectedOpportunityId(reminder._id)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelectedOpportunityId(reminder._id);
                      }
                    }}
                  >
                    <Stack gap="sm">
                      <Group
                        justify="space-between"
                        align="flex-start"
                      >
                        <Stack gap={4} style={{ flex: 1 }}>
                          <Text fw={600}>
                            {reminder.title}
                          </Text>

                          <Text size="sm" c="dimmed">
                            {reminder.organizationName ||
                              "No organization specified"}
                          </Text>
                        </Stack>

                        <Badge
                          color={
                            activeStatus === "overdue"
                              ? "red"
                              : activeStatus === "due"
                                ? "orange"
                                : activeStatus === "sent"
                                  ? "green"
                                  : "blue"
                          }
                          variant="light"
                        >
                          {activeStatus === "sent"
                            ? "Email sent"
                            : REMINDER_TABS.find(
                                (tab) => tab.value === activeStatus,
                              )?.label}
                        </Badge>
                      </Group>

                      <Group gap="xs">
                        <Badge
                          color={
                            reminder.type === "job" ? "blue" : "grape"
                          }
                        >
                          {reminder.type === "job" ? "Job" : "Gig"}
                        </Badge>

                        <Badge variant="outline" color="gray">
                          {reminder.category?.name || "Uncategorized"}
                        </Badge>
                      </Group>

                      <Group gap="xs">
                        <IconCalendar
                          size={16}
                          color="var(--mantine-color-dimmed)"
                        />

                        <Text size="sm" c="dimmed">
                          Follow-up: {formatDateTime(reminder.followUpAt)}
                        </Text>
                      </Group>

                      {activeStatus === "sent" &&
                        reminder.followUpEmailSentAt && (
                          <Text size="xs" c="dimmed">
                            Email sent:{" "}
                            {formatDateTime(
                              reminder.followUpEmailSentAt,
                            )}
                          </Text>
                        )}
                    </Stack>
                  </Card>
                ))}
              </Stack>

              {data.pagination.totalPages > 1 && (
                <Group justify="center" mt="md">
                  <Pagination
                    value={activePage}
                    onChange={handlePageChange}
                    total={data.pagination.totalPages}
                  />
                </Group>
              )}
            </>
          )}
        </Stack>
      )}
    </Stack>

    <OpportunityDetailsModal
      opportunityId={selectedOpportunityId}
      opened={Boolean(selectedOpportunityId)}
      onClose={() => setSelectedOpportunityId(null)}
    />
    </>
  );
};

export default RemindersPage;