/**
 * Server evaluation of the monthly token limits (#1191). Called after each
 * metering sync and after each assistant turn; sends one `consumo_limite`
 * notification per threshold per month (dedupe key per recipient) and
 * answers whether the assistant must stop. Server-only.
 */
import { db } from "@/lib/db/client";
import {
  effectiveUsedTokens,
  isLimitReached,
  pendingThresholds,
  thresholdNotificationText,
  usageMonthOf,
  usageMonthRange,
} from "@/lib/metering/limits";
import { usageLimitDedupeKey, type UsageLimit } from "@/lib/metering/types";
import { notify } from "@/lib/notifications/notify";
import {
  listAdminStaffIds,
  listNotifiedThresholds,
  listUsageLimits,
  sumLocalAssistantTokensByStaff,
  sumUsageDailyTokensByStaff,
} from "@/lib/repositories/metering-repository";
import { staffNameById } from "@/lib/metering/limits-names";

export type MonthUsage = {
  month: string;
  /** Tokens per person (effective: synced plus the local assistant tokens not synced yet). */
  byStaff: Map<string, number>;
  total: number;
};

/** The month's tokens per person and in total. */
export async function loadMonthUsage(now: Date = new Date()): Promise<MonthUsage> {
  const month = usageMonthOf(now);
  const range = usageMonthRange(month);
  // Local instants: a day of slack on each side is trimmed by the month of the row's own day.
  const from = new Date(`${range.from}T00:00:00-06:00`);
  const next = new Date(new Date(`${range.to}T00:00:00-06:00`).getTime() + 24 * 3_600_000);
  const [synced, syncedAssistant, localAssistant] = await Promise.all([
    sumUsageDailyTokensByStaff(range),
    sumUsageDailyTokensByStaff({ ...range, feature: "asistente" }),
    sumLocalAssistantTokensByStaff({ from, to: next }),
  ]);
  const byStaff = new Map<string, number>();
  const ids = new Set([...synced.keys(), ...localAssistant.keys()]);
  let total = 0;
  for (const id of ids) {
    const used = effectiveUsedTokens({
      synced: synced.get(id) ?? 0,
      syncedAssistant: syncedAssistant.get(id) ?? 0,
      localAssistant: localAssistant.get(id) ?? 0,
    });
    byStaff.set(id, used);
    total += used;
  }
  return { month, byStaff, total };
}

function usedOf(limit: UsageLimit, usage: MonthUsage): number {
  return limit.staffId === null ? usage.total : (usage.byStaff.get(limit.staffId) ?? 0);
}

/**
 * Computes the month's usage against every limit and notifies the admins of
 * each threshold crossed and not notified yet. Safe to call as often as
 * wanted: the dedupe key makes each threshold fire once per month.
 */
export async function evaluateUsageLimits(now: Date = new Date()): Promise<{ notified: number }> {
  const limits = await listUsageLimits();
  if (limits.length === 0) return { notified: 0 };
  const usage = await loadMonthUsage(now);
  const admins = await listAdminStaffIds();
  if (admins.length === 0) return { notified: 0 };
  const names = await staffNameById(limits.map((l) => l.staffId).filter((id): id is string => id !== null));

  let notified = 0;
  for (const limit of limits) {
    const used = usedOf(limit, usage);
    const scope = limit.staffId;
    const already = await listNotifiedThresholds({ scope, month: usage.month, thresholds: limit.alertAt });
    for (const threshold of pendingThresholds(used, limit.monthlyTokens, limit.alertAt, already)) {
      const text = thresholdNotificationText({
        threshold,
        scopeName: scope ? (names.get(scope) ?? "una persona") : null,
        usedTokens: used,
        limitTokens: limit.monthlyTokens,
      });
      const { created } = await notify(db, admins, {
        kind: "consumo_limite",
        ...text,
        url: "/ajustes/consumo",
        dedupeKey: usageLimitDedupeKey(scope, usage.month, threshold),
      }, { now });
      notified += created;
    }
  }
  return { notified };
}

/**
 * Whether the assistant must answer with the limit message instead of
 * calling the model: a limit with `stop_on_limit` on that applies to this
 * person (theirs or the workspace's) is reached. With no limit rows, or with
 * `stop_on_limit` off, never blocks.
 */
export async function isAssistantBlockedByLimit(staffId: string, now: Date = new Date()): Promise<boolean> {
  const limits = (await listUsageLimits()).filter((l) => l.stopOnLimit && (l.staffId === null || l.staffId === staffId));
  if (limits.length === 0) return false;
  const usage = await loadMonthUsage(now);
  return limits.some((l) => isLimitReached(usedOf(l, usage), l.monthlyTokens));
}
