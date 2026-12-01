import { describe, expect, it } from "vitest";

import type { VacationLedgerEntry, VacationPolicy } from "@/lib/types/vacations-v2";

import { DEFAULT_VACATION_POLICY } from "./policy";
import { addMonthsToDate, anniversaryDate, daysForSeniority, dueLedgerEntries, ledgerBalance, periodStart, seniorityYears } from "./ledger";

const START = "2023-03-15";

let n = 0;
function entry(over: Partial<VacationLedgerEntry> & Pick<VacationLedgerEntry, "kind" | "days" | "effectiveOn">): VacationLedgerEntry {
  n += 1;
  return {
    id: `e${n}`,
    staffId: "s1",
    expiresOn: null,
    requestId: null,
    reason: null,
    createdBy: null,
    sourceKey: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...over,
  };
}

const withCarry: VacationPolicy = { ...DEFAULT_VACATION_POLICY, carryOver: { maxDays: 5, expireAfterMonths: 6 } };

describe("seniority", () => {
  it("counts full years", () => {
    expect(seniorityYears(START, "2026-03-14")).toBe(2);
    expect(seniorityYears(START, "2026-03-15")).toBe(3);
    expect(seniorityYears(START, "2023-03-14")).toBe(0);
    expect(seniorityYears(START, "2022-01-01")).toBe(0);
  });

  it("moves a 29 February anniversary to 28 February", () => {
    expect(seniorityYears("2024-02-29", "2025-02-27")).toBe(0);
    expect(seniorityYears("2024-02-29", "2025-02-28")).toBe(1);
    expect(anniversaryDate("2024-02-29", 4)).toBe("2028-02-29");
    expect(anniversaryDate("2024-02-29", 1)).toBe("2025-02-28");
  });

  it("matches the LFT table at every boundary", () => {
    const days = (y: number) => daysForSeniority(y, DEFAULT_VACATION_POLICY);
    expect([days(0), days(1), days(2), days(3), days(4), days(5)]).toEqual([0, 12, 14, 16, 18, 20]);
    expect([days(6), days(10), days(11), days(15), days(16), days(20)]).toEqual([22, 22, 24, 24, 26, 26]);
    expect([days(21), days(26), days(31), days(45)]).toEqual([28, 30, 32, 32]);
  });

  it("adds the company extra days on top", () => {
    expect(daysForSeniority(3, { ...DEFAULT_VACATION_POLICY, extraDays: 2 })).toBe(18);
    expect(daysForSeniority(0, { ...DEFAULT_VACATION_POLICY, extraDays: 2 })).toBe(0);
  });

  it("finds the period start", () => {
    expect(periodStart({ policy: DEFAULT_VACATION_POLICY, startDate: START, today: "2026-06-01" })).toBe("2026-03-15");
    expect(periodStart({ policy: DEFAULT_VACATION_POLICY, startDate: "2026-02-01", today: "2026-06-01" })).toBe("2026-02-01");
    expect(periodStart({ policy: { ...DEFAULT_VACATION_POLICY, period: "anio_calendario" }, startDate: START, today: "2026-06-01" })).toBe("2026-01-01");
  });

  it("adds months clamping to the month end", () => {
    expect(addMonthsToDate("2026-03-15", 6)).toBe("2026-09-15");
    expect(addMonthsToDate("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonthsToDate("2026-11-30", 3)).toBe("2027-02-28");
  });
});

describe("dueLedgerEntries", () => {
  const staff = { staffId: "s1", startDate: START };

  it("grants the days of the anniversary", () => {
    const rows = dueLedgerEntries({ entries: [], policy: DEFAULT_VACATION_POLICY, staff, today: "2026-03-15" });
    expect(rows).toEqual([
      { staffId: "s1", kind: "otorgado", days: 16, effectiveOn: "2026-03-15", expiresOn: null, sourceKey: "otorgado:s1:2026-03-15" },
    ]);
  });

  it("keeps granting the latest anniversary on later days, and only once", () => {
    const rows = dueLedgerEntries({ entries: [], policy: DEFAULT_VACATION_POLICY, staff, today: "2026-03-20" });
    expect(rows.map((r) => r.sourceKey)).toEqual(["otorgado:s1:2026-03-15"]);
    const done = entry({ kind: "otorgado", days: 16, effectiveOn: "2026-03-15", sourceKey: "otorgado:s1:2026-03-15" });
    expect(dueLedgerEntries({ entries: [done], policy: DEFAULT_VACATION_POLICY, staff, today: "2026-03-20" })).toEqual([]);
  });

  it("grants nothing before the first year or without a start date", () => {
    expect(dueLedgerEntries({ entries: [], policy: DEFAULT_VACATION_POLICY, staff: { staffId: "s1", startDate: "2026-02-01" }, today: "2026-12-01" })).toEqual([]);
    expect(dueLedgerEntries({ entries: [], policy: DEFAULT_VACATION_POLICY, staff: { staffId: "s1", startDate: null }, today: "2026-12-01" })).toEqual([]);
  });

  it("grants on 1 January with the calendar-year period", () => {
    const policy = { ...DEFAULT_VACATION_POLICY, period: "anio_calendario" as const };
    const rows = dueLedgerEntries({ entries: [], policy, staff, today: "2026-02-10" });
    // Two full years on 1 January 2026.
    expect(rows).toEqual([
      { staffId: "s1", kind: "otorgado", days: 14, effectiveOn: "2026-01-01", expiresOn: null, sourceKey: "otorgado:s1:2026-01-01" },
    ]);
  });

  const prior = [
    entry({ kind: "otorgado", days: 14, effectiveOn: "2025-03-15", sourceKey: "otorgado:s1:2025-03-15" }),
    entry({ kind: "tomado", days: -4, effectiveOn: "2025-06-01" }),
  ];

  it("carries over up to the maximum and expires the rest", () => {
    const rows = dueLedgerEntries({ entries: prior, policy: withCarry, staff, today: "2026-03-15" });
    expect(rows).toEqual([
      { staffId: "s1", kind: "vence", days: -10, effectiveOn: "2026-03-15", expiresOn: null, sourceKey: "vence:s1:2026-03-15" },
      { staffId: "s1", kind: "arrastre", days: 5, effectiveOn: "2026-03-15", expiresOn: "2026-09-15", sourceKey: "arrastre:s1:2026-03-15" },
      { staffId: "s1", kind: "otorgado", days: 16, effectiveOn: "2026-03-15", expiresOn: null, sourceKey: "otorgado:s1:2026-03-15" },
    ]);
  });

  it("drops the leftover when the policy has no carry-over", () => {
    const rows = dueLedgerEntries({ entries: prior, policy: DEFAULT_VACATION_POLICY, staff, today: "2026-03-15" });
    expect(rows.map((r) => [r.kind, r.days])).toEqual([
      ["vence", -10],
      ["otorgado", 16],
    ]);
  });

  it("does not carry a negative balance", () => {
    const owed = [...prior, entry({ kind: "tomado", days: -12, effectiveOn: "2025-09-01" })];
    const rows = dueLedgerEntries({ entries: owed, policy: withCarry, staff, today: "2026-03-15" });
    expect(rows.map((r) => r.kind)).toEqual(["otorgado"]);
  });

  const afterRollover = [
    ...prior,
    entry({ kind: "vence", days: -10, effectiveOn: "2026-03-15", sourceKey: "vence:s1:2026-03-15" }),
    entry({ kind: "arrastre", days: 5, effectiveOn: "2026-03-15", expiresOn: "2026-09-15", sourceKey: "arrastre:s1:2026-03-15" }),
    entry({ kind: "otorgado", days: 16, effectiveOn: "2026-03-15", sourceKey: "otorgado:s1:2026-03-15" }),
    entry({ kind: "tomado", days: -2, effectiveOn: "2026-05-04" }),
  ];

  it("expires the unused carry-over on its day, once", () => {
    expect(dueLedgerEntries({ entries: afterRollover, policy: withCarry, staff, today: "2026-09-14" })).toEqual([]);
    const rows = dueLedgerEntries({ entries: afterRollover, policy: withCarry, staff, today: "2026-09-15" });
    expect(rows).toEqual([
      { staffId: "s1", kind: "vence", days: -3, effectiveOn: "2026-09-15", expiresOn: null, sourceKey: "vence:s1:carry:2026-03-15" },
    ]);
    const done = entry({ kind: "vence", days: -3, effectiveOn: "2026-09-15", sourceKey: "vence:s1:carry:2026-03-15" });
    expect(dueLedgerEntries({ entries: [...afterRollover, done], policy: withCarry, staff, today: "2026-09-16" })).toEqual([]);
  });

  it("expires nothing when the carry-over was all used", () => {
    const used = [...afterRollover, entry({ kind: "tomado", days: -4, effectiveOn: "2026-06-01" })];
    expect(dueLedgerEntries({ entries: used, policy: withCarry, staff, today: "2026-09-15" })).toEqual([]);
  });
});

describe("ledgerBalance", () => {
  const entries = [
    entry({ kind: "otorgado", days: 14, effectiveOn: "2025-03-15" }),
    entry({ kind: "tomado", days: -4, effectiveOn: "2025-06-01" }),
    entry({ kind: "vence", days: -10, effectiveOn: "2026-03-15" }),
    entry({ kind: "arrastre", days: 5, effectiveOn: "2026-03-15", expiresOn: "2026-09-15" }),
    entry({ kind: "otorgado", days: 16, effectiveOn: "2026-03-15" }),
    entry({ kind: "tomado", days: -2, effectiveOn: "2026-05-04" }),
    entry({ kind: "tomado", days: -3, effectiveOn: "2026-12-21" }),
  ];

  it("is the sum of the ledger with the days ahead already taken off", () => {
    const b = ledgerBalance({ entries, policy: withCarry, startDate: START, today: "2026-06-01" });
    // 14 - 4 - 10 + 5 + 16 - 2 - 3 (ahead)
    expect(b.available).toBe(16);
    expect(b.taken).toBe(2);
    expect(b.pending).toBe(0);
    expect(b.seniorityYears).toBe(3);
    expect(b.daysPerYear).toBe(16);
  });

  it("shows the carry-over still open and when it expires", () => {
    const b = ledgerBalance({ entries, policy: withCarry, startDate: START, today: "2026-06-01" });
    expect(b.expiring).toEqual({ days: 3, on: "2026-09-15" });
    expect(ledgerBalance({ entries, policy: withCarry, startDate: START, today: "2026-09-15" }).expiring).toBeNull();
  });

  it("takes pending requests off what is available", () => {
    const b = ledgerBalance({ entries, policy: withCarry, startDate: START, today: "2026-06-01", pendingDays: 1.5 });
    expect(b.pending).toBe(1.5);
    expect(b.available).toBe(14.5);
  });

  it("is all zero without rows or a start date", () => {
    expect(ledgerBalance({ entries: [], policy: DEFAULT_VACATION_POLICY, startDate: null, today: "2026-12-01" })).toEqual({
      seniorityYears: 0,
      daysPerYear: 0,
      available: 0,
      taken: 0,
      pending: 0,
      expiring: null,
    });
  });

  it("counts adjustments", () => {
    const rows = [entry({ kind: "ajuste", days: 2.5, effectiveOn: "2026-01-10", reason: "Compensación" })];
    expect(ledgerBalance({ entries: rows, policy: DEFAULT_VACATION_POLICY, startDate: START, today: "2026-06-01" }).available).toBe(2.5);
  });
});
