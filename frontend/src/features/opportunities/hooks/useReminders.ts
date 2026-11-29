import { useQuery } from "@tanstack/react-query";

import { opportunityService } from "../services/opportunityService";

import type { ReminderListParams } from "../types/opportunityTypes";

export const reminderKeys = {
  all: ["reminders"] as const,

  lists: () => [...reminderKeys.all, "list"] as const,

  list: (params: ReminderListParams) =>
    [...reminderKeys.lists(), params] as const,
};

export const useReminders = (
  params: ReminderListParams = {},
) => {
  return useQuery({
    queryKey: reminderKeys.list(params),
    queryFn: () => opportunityService.getReminders(params),
  });
};