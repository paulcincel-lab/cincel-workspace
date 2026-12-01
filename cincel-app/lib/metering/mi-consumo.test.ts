// @vitest-environment node
import { describe, expect, it } from "vitest";

import { buildMiConsumo, monthPeriod } from "@/lib/metering/mi-consumo";

const period = { from: "2026-12-01", to: "2026-12-31" };
const rows = [
  { day: "2026-12-01", feature: "asistente" as const, inputTokens: 100, outputTokens: 50, costMxn: 1.5 },
  { day: "2026-12-01", feature: "correo" as const, inputTokens: 10, outputTokens: 10, costMxn: 0.25 },
  { day: "2026-12-03", feature: "asistente" as const, inputTokens: 200, outputTokens: 0, costMxn: 2 },
];
const base = { period, rows, limitTokens: 1000, showLimit: true, conversations: 4, updatedAt: null };

describe("monthPeriod", () => {
  it("returns the first and last day of the month", () => {
    expect(monthPeriod("2026-12-15")).toEqual(period);
    expect(monthPeriod("2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
});

describe("buildMiConsumo", () => {
  it("sums tokens by day and by function and zero-fills the month", () => {
    const data = buildMiConsumo({ ...base, detail: "tokens" });
    expect(data.totalTokens).toBe(370);
    expect(data.byDay).toHaveLength(31);
    expect(data.byDay[0]).toMatchObject({ day: "2026-12-01", tokens: 170 });
    expect(data.byDay[1]).toMatchObject({ day: "2026-12-02", tokens: 0 });
    expect(data.byFeature.map((f) => [f.feature, f.tokens])).toEqual([
      ["asistente", 350],
      ["correo", 20],
    ]);
    expect(data.conversations).toBe(4);
  });

  it("never carries cost unless the policy shows it", () => {
    const tokens = buildMiConsumo({ ...base, detail: "tokens" });
    expect(tokens.totalCostMxn).toBeNull();
    expect(tokens.byDay.every((d) => d.costMxn === null)).toBe(true);
    expect(tokens.byFeature.every((f) => f.costMxn === null)).toBe(true);

    const withCost = buildMiConsumo({ ...base, detail: "tokens_y_costo" });
    expect(withCost.totalCostMxn).toBeCloseTo(3.75);
    expect(withCost.byFeature[0]?.costMxn).toBeCloseTo(3.5);
  });

  it("shows the personal limit only when the policy allows it", () => {
    expect(buildMiConsumo({ ...base, detail: "tokens" })).toMatchObject({ limitTokens: 1000, usedPct: 37 });
    expect(buildMiConsumo({ ...base, detail: "tokens", showLimit: false })).toMatchObject({ limitTokens: null, usedPct: null });
    expect(buildMiConsumo({ ...base, detail: "tokens", limitTokens: null })).toMatchObject({ limitTokens: null, usedPct: null });
  });
});
