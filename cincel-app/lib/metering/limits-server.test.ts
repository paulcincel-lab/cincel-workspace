import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  listUsageLimits: vi.fn(),
  sumUsageDailyTokensByStaff: vi.fn(),
  sumLocalAssistantTokensByStaff: vi.fn(),
  listNotifiedThresholds: vi.fn(),
  listAdminStaffIds: vi.fn(),
  notify: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({ db: {} }));
vi.mock("@/lib/repositories/metering-repository", () => ({
  listUsageLimits: m.listUsageLimits,
  sumUsageDailyTokensByStaff: m.sumUsageDailyTokensByStaff,
  sumLocalAssistantTokensByStaff: m.sumLocalAssistantTokensByStaff,
  listNotifiedThresholds: m.listNotifiedThresholds,
  listAdminStaffIds: m.listAdminStaffIds,
}));
vi.mock("@/lib/notifications/notify", () => ({ notify: m.notify }));
vi.mock("@/lib/metering/limits-names", () => ({ staffNameById: vi.fn().mockResolvedValue(new Map([["p1", "Ana Pérez"]])) }));

import { evaluateUsageLimits, isAssistantBlockedByLimit } from "@/lib/metering/limits-server";

const NOW = new Date("2026-12-10T18:00:00Z");
const limit = (over: object) => ({ id: "l", staffId: null, monthlyTokens: 1000, alertAt: [80, 100], stopOnLimit: false, ...over });

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  m.sumUsageDailyTokensByStaff.mockResolvedValue(new Map([["p1", 850]]));
  m.sumLocalAssistantTokensByStaff.mockResolvedValue(new Map());
  m.listNotifiedThresholds.mockResolvedValue([]);
  m.listAdminStaffIds.mockResolvedValue(["admin"]);
  m.notify.mockResolvedValue({ created: 1 });
});

describe("evaluateUsageLimits", () => {
  it("does nothing without limit rows", async () => {
    m.listUsageLimits.mockResolvedValue([]);
    expect(await evaluateUsageLimits(NOW)).toEqual({ notified: 0 });
    expect(m.notify).not.toHaveBeenCalled();
  });

  it("notifies the admins once per threshold with a per-month dedupe key", async () => {
    m.listUsageLimits.mockResolvedValue([limit({})]);
    await evaluateUsageLimits(NOW);
    expect(m.notify).toHaveBeenCalledTimes(1);
    expect(m.notify.mock.calls[0][1]).toEqual(["admin"]);
    expect(m.notify.mock.calls[0][2]).toMatchObject({ kind: "consumo_limite", dedupeKey: "consumo_limite:workspace:2026-12:80" });
  });

  it("skips a threshold already notified this month", async () => {
    m.listUsageLimits.mockResolvedValue([limit({})]);
    m.listNotifiedThresholds.mockResolvedValue([80]);
    await evaluateUsageLimits(NOW);
    expect(m.notify).not.toHaveBeenCalled();
  });

  it("scopes a personal limit to that person's usage", async () => {
    m.listUsageLimits.mockResolvedValue([limit({ staffId: "p1", monthlyTokens: 800 })]);
    await evaluateUsageLimits(NOW);
    const keys = m.notify.mock.calls.map((c) => c[2].dedupeKey);
    expect(keys).toEqual(["consumo_limite:p1:2026-12:80", "consumo_limite:p1:2026-12:100"]);
  });
});

describe("isAssistantBlockedByLimit", () => {
  it("never blocks with no limits or with stop_on_limit off", async () => {
    m.listUsageLimits.mockResolvedValue([]);
    expect(await isAssistantBlockedByLimit("p1", NOW)).toBe(false);
    m.listUsageLimits.mockResolvedValue([limit({ monthlyTokens: 100 })]);
    expect(await isAssistantBlockedByLimit("p1", NOW)).toBe(false);
  });

  it("blocks when a stop_on_limit limit of the person or the workspace is reached", async () => {
    m.listUsageLimits.mockResolvedValue([limit({ monthlyTokens: 800, stopOnLimit: true })]);
    expect(await isAssistantBlockedByLimit("p1", NOW)).toBe(true);
    m.listUsageLimits.mockResolvedValue([limit({ staffId: "p1", monthlyTokens: 900, stopOnLimit: true })]);
    expect(await isAssistantBlockedByLimit("p1", NOW)).toBe(false);
  });

  it("ignores another person's limit", async () => {
    m.listUsageLimits.mockResolvedValue([limit({ staffId: "p2", monthlyTokens: 1, stopOnLimit: true })]);
    expect(await isAssistantBlockedByLimit("p1", NOW)).toBe(false);
  });
});
