import { describe, expect, it } from "vitest";

import {
  crossedThresholds,
  effectiveUsedTokens,
  isLimitReached,
  pendingThresholds,
  usageMonthOf,
  usageMonthRange,
  usageVsLimit,
  usedPercent,
} from "@/lib/metering/limits";

describe("threshold math", () => {
  it("computes the used percent, rounded down", () => {
    expect(usedPercent(799, 1000)).toBe(79);
    expect(usedPercent(800, 1000)).toBe(80);
    expect(usedPercent(2500, 1000)).toBe(250);
    expect(usedPercent(0, 1000)).toBe(0);
    expect(usedPercent(10, 0)).toBe(0);
  });

  it("lists the thresholds reached", () => {
    expect(crossedThresholds(790, 1000, [80, 100])).toEqual([]);
    expect(crossedThresholds(850, 1000, [100, 80])).toEqual([80]);
    expect(crossedThresholds(1000, 1000, [80, 100, 100])).toEqual([80, 100]);
  });

  it("fires each threshold once: already notified ones are skipped", () => {
    expect(pendingThresholds(850, 1000, [80, 100], [])).toEqual([80]);
    expect(pendingThresholds(850, 1000, [80, 100], [80])).toEqual([]);
    expect(pendingThresholds(1200, 1000, [80, 100], [80])).toEqual([100]);
    expect(pendingThresholds(1200, 1000, [80, 100], [80, 100])).toEqual([]);
  });

  it("reaches the limit at 100 %", () => {
    expect(isLimitReached(999, 1000)).toBe(false);
    expect(isLimitReached(1000, 1000)).toBe(true);
    expect(isLimitReached(5, 0)).toBe(false);
  });

  it("adds the local assistant tokens the sync has not reported yet", () => {
    expect(effectiveUsedTokens({ synced: 500, syncedAssistant: 300, localAssistant: 450 })).toBe(650);
    expect(effectiveUsedTokens({ synced: 500, syncedAssistant: 300, localAssistant: 100 })).toBe(500);
  });

  it("builds the usage against the limit, with no percent without a limit", () => {
    expect(usageVsLimit({ month: "2026-12", staffId: null, usedTokens: 50, limit: null }).usedPct).toBeNull();
    expect(usageVsLimit({ month: "2026-12", staffId: null, usedTokens: 50, limit: { monthlyTokens: 100 } }).usedPct).toBe(50);
  });
});

describe("month", () => {
  it("uses the org's local month", () => {
    expect(usageMonthOf(new Date("2026-12-01T03:00:00Z"))).toBe("2026-11");
    expect(usageMonthOf(new Date("2026-12-01T07:00:00Z"))).toBe("2026-12");
  });

  it("gives the first and last day", () => {
    expect(usageMonthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(usageMonthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});
