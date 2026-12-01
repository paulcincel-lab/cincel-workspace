// @vitest-environment node
/**
 * Mi consumo loader (#1190): the query reads `usage_daily` with the session
 * user's staff id only, and nothing when the policy says no.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { DEFAULT_USAGE_VISIBILITY } from "@/lib/metering/schemas";
import type { UsageVisibilityPolicy } from "@/lib/metering/types";

const state = vi.hoisted(() => ({
  policy: null as unknown,
  override: "hereda" as string,
}));

vi.mock("@/lib/metering/visibility-server", async () => {
  const { canSeeOwnUsage } = await import("@/lib/metering/visibility");
  return {
    getUsageVisibilityPolicy: vi.fn(async () => state.policy),
    resolveOwnUsageAccess: vi.fn(async (user: AuthenticatedUser) => ({
      allowed: canSeeOwnUsage(user, state.policy as never, state.override as never),
      policy: state.policy,
      override: state.override,
    })),
  };
});

const repo = vi.hoisted(() => ({
  listUsageDaily: vi.fn(async () => [] as unknown[]),
  listUsageLimits: vi.fn(async () => [] as unknown[]),
  countAssistantThreadsInPeriod: vi.fn(async () => 2),
  latestUsageDailyUpdate: vi.fn(async () => null),
  listUsageVisibilityOverrides: vi.fn(async () => []),
}));
vi.mock("@/lib/repositories/metering-repository", () => repo);
vi.mock("@/lib/repositories/staff-repository", () => ({ listStaff: vi.fn(async () => []) }));

import { loadMiConsumo } from "./consumo-visibilidad";

const user = (id: string, access = "Colaborador") => ({ access, member: { id } }) as unknown as AuthenticatedUser;
const policy = (patch: Partial<UsageVisibilityPolicy> = {}): UsageVisibilityPolicy => ({ ...DEFAULT_USAGE_VISIBILITY, ...patch });

beforeEach(() => {
  vi.clearAllMocks();
  state.policy = policy({ mode: "todo_el_equipo" });
  state.override = "hereda";
});

describe("loadMiConsumo", () => {
  it("returns null and reads nothing when the policy does not allow it", async () => {
    state.policy = policy({ mode: "nadie" });
    expect(await loadMiConsumo(user("s1"))).toBeNull();
    expect(repo.listUsageDaily).not.toHaveBeenCalled();
  });

  it("queries only the session user's own rows", async () => {
    await loadMiConsumo(user("staff-me"), new Date("2026-12-10T18:00:00Z"));
    expect(repo.listUsageDaily).toHaveBeenCalledTimes(1);
    expect(repo.listUsageDaily).toHaveBeenCalledWith({ from: "2026-12-01", to: "2026-12-31", staffId: "staff-me" });
    expect(repo.countAssistantThreadsInPeriod).toHaveBeenCalledWith(expect.objectContaining({ staffId: "staff-me" }));
  });

  it("takes no input that could change whose rows it reads", () => {
    expect(loadMiConsumo.length).toBeLessThanOrEqual(2);
  });

  it("strips the cost and the limit unless the policy shows them", async () => {
    repo.listUsageDaily.mockResolvedValueOnce([
      { day: "2026-12-02", feature: "asistente", inputTokens: 5, outputTokens: 5, costMxn: 3 },
    ]);
    repo.listUsageLimits.mockResolvedValue([{ staffId: "s1", monthlyTokens: 100 }]);
    const data = await loadMiConsumo(user("s1"), new Date("2026-12-10T18:00:00Z"));
    expect(data?.totalTokens).toBe(10);
    expect(data?.totalCostMxn).toBeNull();
    expect(data?.limitTokens).toBeNull();
    expect(repo.listUsageLimits).not.toHaveBeenCalled();
  });

  it("shows the cost and the personal limit when the policy allows it", async () => {
    state.policy = policy({ mode: "todo_el_equipo", detail: "tokens_y_costo", showPersonalLimit: true });
    repo.listUsageDaily.mockResolvedValueOnce([
      { day: "2026-12-02", feature: "asistente", inputTokens: 5, outputTokens: 5, costMxn: 3 },
    ]);
    repo.listUsageLimits.mockResolvedValue([
      { staffId: null, monthlyTokens: 999 },
      { staffId: "s1", monthlyTokens: 100 },
    ]);
    const data = await loadMiConsumo(user("s1"), new Date("2026-12-10T18:00:00Z"));
    expect(data?.totalCostMxn).toBe(3);
    expect(data?.limitTokens).toBe(100);
  });
});
