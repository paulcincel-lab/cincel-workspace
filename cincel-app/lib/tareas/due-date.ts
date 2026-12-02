import { isDueDateLate } from "@/lib/tasks/status-options";
import type { TaskListItem } from "@/lib/types/core";

const DUE_DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });

/** "22 jul" (es-MX, lowercase); "—" without a date. */
export function formatDueDate(date: string | null): string {
  if (!date) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!match) return date;
  return DUE_DATE.format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).toLowerCase().replace(".", "");
}

/** Whether the task's commitment date is before `today` (`YYYY-MM-DD`) and the task is still open. */
export function isTaskLate(task: Pick<TaskListItem, "commitmentDate" | "status" | "customStatus">, today: string): boolean {
  return isDueDateLate(task.commitmentDate, today, task);
}
