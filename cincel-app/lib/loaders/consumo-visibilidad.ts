import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { isSettingsAdministrator } from "@/lib/auth/ajustes-segments";
import { normalizeSystemAccessRole } from "@/lib/data/roles";
import { localDate } from "@/lib/time-tracking/local-time";
import { buildMiConsumo, monthPeriod, type MiConsumoData } from "@/lib/metering/mi-consumo";
import type { UsageVisibilityPageData } from "@/lib/metering/visibility-settings";
import { getUsageVisibilityPolicy, resolveOwnUsageAccess } from "@/lib/metering/visibility-server";
import { countAssistantThreadsInPeriod, latestUsageDailyUpdate, listUsageDaily, listUsageLimits, listUsageVisibilityOverrides } from "@/lib/repositories/metering-repository";
import { listStaff } from "@/lib/repositories/staff-repository";

/**
 * Loaders of #1190. `loadUsageVisibility` is admin-only (the policy and the
 * people list); `loadMiConsumo` returns the signed-in person's own usage, or
 * null when `canSeeOwnUsage` says no (the page then 404s).
 */
export async function loadUsageVisibility(user: AuthenticatedUser): Promise<UsageVisibilityPageData> {
  if (!isSettingsAdministrator(user)) throw new Error("FORBIDDEN: usage visibility");
  const [policy, overrides, people] = await Promise.all([
    getUsageVisibilityPolicy(),
    listUsageVisibilityOverrides(),
    listStaff(),
  ]);
  const byStaff = new Map(overrides.map((o) => [o.staffId, o.override]));
  return {
    policy,
    people: people
      .map((p) => ({
        id: p.id,
        name: [p.name, p.lastName].filter(Boolean).join(" "),
        access: normalizeSystemAccessRole(p.role),
        override: byStaff.get(p.id) ?? "hereda",
      })),
  };
}

export async function loadMiConsumo(user: AuthenticatedUser, now: Date = new Date()): Promise<MiConsumoData | null> {
  const { allowed, policy } = await resolveOwnUsageAccess(user);
  if (!allowed) return null;
  const period = monthPeriod(localDate(now));
  // Own rows only: the staff id is always the session's, never an input.
  const staffId = user.member.id;
  const [rows, limits, conversations, updatedAt] = await Promise.all([
    listUsageDaily({ from: period.from, to: period.to, staffId }),
    policy.showPersonalLimit ? listUsageLimits() : Promise.resolve([]),
    countAssistantThreadsInPeriod({ staffId, ...period }),
    latestUsageDailyUpdate({ ...period, staffId }),
  ]);
  const limit = limits.find((l) => l.staffId === staffId) ?? null;
  return buildMiConsumo({
    period,
    rows,
    detail: policy.detail,
    limitTokens: limit?.monthlyTokens ?? null,
    showLimit: policy.showPersonalLimit,
    conversations,
    updatedAt,
  });
}
