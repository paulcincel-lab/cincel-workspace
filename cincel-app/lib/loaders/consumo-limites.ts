import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { isSettingsAdministrator } from "@/lib/auth/ajustes-segments";
import { usageVsLimit } from "@/lib/metering/limits";
import { loadMonthUsage } from "@/lib/metering/limits-server";
import type { UsageLimitsPageData } from "@/lib/metering/limits-settings";
import { listNotifiedThresholds, listUsageLimits } from "@/lib/repositories/metering-repository";
import { listStaff } from "@/lib/repositories/staff-repository";

/** Ajustes › Consumo › Alertas (#1191): the limits, the people and the month's usage against each. Administrators only. */
export async function loadUsageLimits(user: AuthenticatedUser): Promise<UsageLimitsPageData> {
  if (!isSettingsAdministrator(user)) throw new Error("FORBIDDEN: usage limits");
  const [limits, people, usage] = await Promise.all([listUsageLimits(), listStaff(), loadMonthUsage()]);
  const entries = await Promise.all(
    limits.map(async (limit) => {
      const used = limit.staffId === null ? usage.total : (usage.byStaff.get(limit.staffId) ?? 0);
      const notifiedAt = await listNotifiedThresholds({ scope: limit.staffId, month: usage.month, thresholds: limit.alertAt });
      return [limit.staffId ?? "workspace", usageVsLimit({ month: usage.month, staffId: limit.staffId, usedTokens: used, limit, notifiedAt })] as const;
    }),
  );
  return {
    month: usage.month,
    workspace: limits.find((l) => l.staffId === null) ?? null,
    people: limits.filter((l) => l.staffId !== null),
    staff: people.map((p) => ({ id: p.id, name: [p.name, p.lastName].filter(Boolean).join(" ") })),
    usage: Object.fromEntries(entries),
  };
}
