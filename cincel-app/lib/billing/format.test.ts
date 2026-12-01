import { describe, expect, it } from "vitest";

import {
  daysBetween,
  fillDailyCosts,
  formatAgo,
  formatMonthYear,
  formatMxn,
  formatPeriod,
  formatShortDate,
  monthPeriod,
  nextDay,
  projectPeriodCost,
  unitPrice,
} from "./format";

describe("billing format", () => {
  it("formats MXN and short dates in es-MX", () => {
    expect(formatMxn(1234.5)).toMatch(/^\$1,234\.50$/);
    expect(formatShortDate("2026-11-01")).toBe("1 nov");
    expect(formatMonthYear("2026-11-20")).toBe("nov 2026");
    expect(formatPeriod({ from: "2026-11-01", to: "2026-11-30" })).toBe("1 nov – 30 nov");
  });

  it("builds the month period and the next day", () => {
    expect(monthPeriod("2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthPeriod("2026-12-01")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(daysBetween("2026-11-01", "2026-11-11")).toBe(10);
  });

  it("projects the cost to the close of the period", () => {
    const period = { from: "2026-11-01", to: "2026-11-30" };
    expect(projectPeriodCost(100, period, "2026-11-10")).toBeCloseTo(300);
    expect(projectPeriodCost(100, period, "2026-11-30")).toBe(100);
    expect(projectPeriodCost(0, period, "2026-11-01")).toBe(0);
  });

  it("fills one cost per day with zeros for the missing ones", () => {
    const rows = [
      { day: "2026-11-01", costMxn: 2 },
      { day: "2026-11-01", costMxn: 3 },
      { day: "2026-11-03", costMxn: 1 },
    ];
    expect(fillDailyCosts(rows, "2026-11-01", "2026-11-03")).toEqual([
      { day: "2026-11-01", costMxn: 5 },
      { day: "2026-11-02", costMxn: 0 },
      { day: "2026-11-03", costMxn: 1 },
    ]);
  });

  it("says how long ago and computes unit prices", () => {
    const now = new Date("2026-11-10T12:00:00Z");
    expect(formatAgo("2026-11-10T11:56:00Z", now)).toBe("hace 4 min");
    expect(formatAgo("2026-11-10T10:00:00Z", now)).toBe("hace 2 h");
    expect(formatAgo("2026-11-10T12:00:00Z", now)).toBe("justo ahora");
    expect(unitPrice(50, 10)).toBe(5);
    expect(unitPrice(50, null)).toBeNull();
    expect(unitPrice(50, 0)).toBeNull();
  });
});
