import {
  Alert,
  Anchor,
  Badge,
  Divider,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { IconAlertCircle } from "@tabler/icons-react";

import { useOpportunity } from "../hooks/useOpportunities";
import {
  formatDate,
  formatStatus,
} from "../utils/opportunityFormatters";

interface OpportunityDetailsModalProps {
  opportunityId: string | null;
  opened: boolean;
  onClose: () => void;
}

const OpportunityDetailsModal = ({
  opportunityId,
  opened,
  onClose,
}: OpportunityDetailsModalProps) => {
  const {
    data: opportunity,
    isPending,
    isError,
    error,
  } = useOpportunity(opportunityId ?? "");

  const statusHistory = [...(opportunity?.statusHistory ?? [])].sort(
    (a, b) =>
      new Date(b.changedAt).getTime() -
      new Date(a.changedAt).getTime(),
  );

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title="Opportunity details"
      centered
      size="lg"
      scrollAreaComponent={undefined}
    >
      {isPending ? (
        <Stack align="center" py="xl">
          <Loader color="brand" />
          <Text size="sm" c="dimmed">
            Loading opportunity details...
          </Text>
        </Stack>
      ) : isError ? (
        <Alert
          icon={<IconAlertCircle size={18} />}
          color="red"
          title="Unable to load opportunity"
        >
          {error instanceof Error
            ? error.message
            : "Something went wrong. Please try again."}
        </Alert>
      ) : !opportunity ? (
        <Text size="sm" c="dimmed">
          Opportunity not found.
        </Text>
      ) : (
        <Stack gap="lg">
          <Stack gap={4}>
            <Group gap="xs">
              <Badge
                color={opportunity.type === "job" ? "blue" : "grape"}
              >
                {opportunity.type === "job" ? "Job" : "Gig"}
              </Badge>

              <Badge variant="light" color="gray">
                {formatStatus(opportunity.status)}
              </Badge>
            </Group>

            <Title order={3}>{opportunity.title}</Title>

            <Text size="sm" c="dimmed">
              {opportunity.organizationName || "No organization specified"}
            </Text>
          </Stack>

          <Divider />

          <Stack gap="sm">
            <Text fw={600} size="sm">
              Overview
            </Text>

            <Group justify="space-between">
              <Text size="sm" c="dimmed">Category</Text>
              <Text size="sm">
                {opportunity.category?.name || "Uncategorized"}
              </Text>
            </Group>

            <Group justify="space-between">
              <Text size="sm" c="dimmed">Created</Text>
              <Text size="sm">
                {formatDate(opportunity.createdAt)}
              </Text>
            </Group>

            <Group justify="space-between">
              <Text size="sm" c="dimmed">Last status change</Text>
              <Text size="sm">
                {formatDate(opportunity.statusChangedAt)}
              </Text>
            </Group>

            {opportunity.appliedAt && (
              <Group justify="space-between">
                <Text size="sm" c="dimmed">Applied</Text>
                <Text size="sm">
                  {formatDate(opportunity.appliedAt)}
                </Text>
              </Group>
            )}

            {opportunity.followUpAt && (
              <Group justify="space-between">
                <Text size="sm" c="dimmed">Follow-up</Text>
                <Text size="sm">
                  {formatDate(opportunity.followUpAt)}
                </Text>
              </Group>
            )}

            {opportunity.link && (
              <Group justify="space-between">
                <Text size="sm" c="dimmed">Link</Text>
                <Anchor
                  href={opportunity.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  size="sm"
                >
                  Open opportunity
                </Anchor>
              </Group>
            )}
          </Stack>

          {opportunity.notes && (
            <>
              <Divider />

              <Stack gap="xs">
                <Text fw={600} size="sm">Notes</Text>
                <Text size="sm" style={{ whiteSpace: "pre-wrap" }}>
                  {opportunity.notes}
                </Text>
              </Stack>
            </>
          )}

          <Divider />

          <Stack gap="sm">
            <Text fw={600} size="sm">Status history</Text>

            {statusHistory.length === 0 ? (
              <Text size="sm" c="dimmed">
                No status history available.
              </Text>
            ) : (
              statusHistory.map((entry, index) => (
                <Group
                  key={`${entry.changedAt}-${index}`}
                  justify="space-between"
                  align="flex-start"
                  wrap="nowrap"
                >
                  <Stack gap={2}>
                    <Text size="sm" fw={500}>
                      {entry.fromStatus
                        ? `${formatStatus(entry.fromStatus)} → ${formatStatus(entry.toStatus)}`
                        : `Created as ${formatStatus(entry.toStatus)}`}
                    </Text>

                    <Text size="xs" c="dimmed">
                      {formatDate(entry.changedAt)}
                    </Text>
                  </Stack>

                  <Badge variant="light" color="gray">
                    {formatStatus(entry.toStatus)}
                  </Badge>
                </Group>
              ))
            )}
          </Stack>
        </Stack>
      )}
    </Modal>
  );
};

export default OpportunityDetailsModal;
