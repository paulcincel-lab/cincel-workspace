// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { VacationLedgerEntry } from "@/lib/types/vacations-v2";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", () => ({ db: {} }));

import { DEFAULT_VACATION_POLICY } from "./policy";
import { vacationBalance } from "./balance";
import { dueLedgerEntries, ledgerBalance, legacyAsLedgerBalance, openingEntries, openingSourceKey, usesLedgerBalance } from "./ledger";

const TODAY = "2026-06-10";
let n = 0;
function row(over: Partial<VacationLedgerEntry> & Pick<VacationLedgerEntry, "kind" | "days" | "effectiveOn">): VacationLedgerEntry {
  n += 1;
  return { id: `e${n}`, staffId: "s1", expiresOn: null, requestId: null, reason: null, createdBy: null, sourceKey: null, createdAt: "2026-01-01T00:00:00.000Z", ...over };
}
const toEntries = (rows: ReturnType<typeof openingEntries>): VacationLedgerEntry[] => rows.map((r) => row(r));

describe("no hire date keeps the old balance", () => {
  it("uses the old result, whatever the ledger or created_at say", () => {
    const old = vacationBalance({ entitled: 12, requests: [{ from: "2026-02-02", to: "2026-02-04", status: "aprobada", days: 3 }], today: TODAY });
    expect(usesLedgerBalance({ hireDate: null, entries: [], staffId: "s1" })).toBe(false);
    // a hire date without the opening entry is still the old balance
    expect(usesLedgerBalance({ hireDate: "2020-01-01", entries: [], staffId: "s1" })).toBe(false);
    expect(legacyAsLedgerBalance({ balance: old })).toMatchObject({ daysPerYear: 12, available: 9, taken: 3, pending: 0, expiring: null });
  });
});

describe("opening entry", () => {
  it("makes the ledger balance equal the old one", () => {
    const entries = [row({ kind: "tomado", days: -2, effectiveOn: "2026-03-01" })];
    const rows = openingEntries({ staffId: "s1", entries, oldAvailable: 9, today: TODAY });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "ajuste", reason: "Saldo inicial", sourceKey: openingSourceKey("s1"), effectiveOn: TODAY, days: 11 });
    const after = ledgerBalance({ entries: [...entries, ...toEntries(rows)], policy: DEFAULT_VACATION_POLICY, startDate: "2019-02-01", today: TODAY });
    expect(after.available).toBe(9);
  });

  it("keeps the equality for under one year and with an anniversary already passed", () => {
    for (const startDate of ["2026-01-15", "2019-02-01"]) {
      const rows = toEntries(openingEntries({ staffId: "s1", entries: [], oldAvailable: 12, today: TODAY }));
      expect(ledgerBalance({ entries: rows, policy: DEFAULT_VACATION_POLICY, startDate, today: TODAY }).available).toBe(12);
    }
  });

  it("marks the opening even when nothing has to be added", () => {
    const rows = openingEntries({ staffId: "s1", entries: [], oldAvailable: 0, today: TODAY });
    expect(rows.map((r) => r.days)).toEqual([0.01, -0.01]);
    expect(rows.every((r) => r.days !== 0)).toBe(true);
  });

  it("is idempotent", () => {
    const first = toEntries(openingEntries({ staffId: "s1", entries: [], oldAvailable: 9, today: TODAY }));
    expect(openingEntries({ staffId: "s1", entries: first, oldAvailable: 9, today: "2026-07-01" })).toEqual([]);
  });

  it("the cron only accrues anniversaries after it", () => {
    const opening = toEntries(openingEntries({ staffId: "s1", entries: [], oldAvailable: 9, today: TODAY }));
    const staff = { staffId: "s1", startDate: "2019-02-01" };
    // the anniversary of 1 February was before the opening: already inside it
    expect(dueLedgerEntries({ entries: opening, policy: DEFAULT_VACATION_POLICY, staff, today: TODAY })).toEqual([]);
    const next = dueLedgerEntries({ entries: opening, policy: DEFAULT_VACATION_POLICY, staff, today: "2027-02-01" });
    expect(next.some((r) => r.kind === "otorgado" && r.effectiveOn === "2027-02-01")).toBe(true);
  });
});

describe("cron skips people without hire date", () => {
  it("adds nothing for people the repository does not list or that have no opening", async () => {
    const append = vi.fn(async () => ({ ok: true as const }));
    vi.resetModules();
    vi.doMock("@/lib/repositories/vacation-policy-repository", () => ({ getVacationPolicy: async () => DEFAULT_VACATION_POLICY }));
    vi.doMock("@/lib/repositories/vacation-ledger-repository", () => ({
      // listStaffForLedger only returns people with a hire date; s2 has one but no opening entry yet
      listStaffForLedger: async () => [{ staffId: "s2", startDate: "2020-01-01" }],
      listLedgerEntriesFor: async () => [],
      appendLedgerEntries: append,
    }));
    const { runVacationLedger: run } = await import("@/lib/cron/jobs/vacation-ledger");
    expect(await run({} as never, TODAY)).toBe(0);
    expect(append).not.toHaveBeenCalled();
    vi.doUnmock("@/lib/repositories/vacation-policy-repository");
    vi.doUnmock("@/lib/repositories/vacation-ledger-repository");
  });
});
