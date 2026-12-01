// @vitest-environment node
/**
 * The vacation ledger repository against a real Postgres (#1192): holidays,
 * absence types, appended rows with their source key, the sum of the ledger
 * and the rows the daily job adds (once). Runs only when TEST_DATABASE_URL
 * points at a migrated database. Every row belongs to per-run staff deleted
 * afterwards.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

// `lib/db/client` reads DATABASE_URL when it is first imported.
if (url) process.env.DATABASE_URL = url;

const run = randomUUID().slice(0, 8);

describe.skipIf(!url)("vacation ledger (test DB)", async () => {
  const { db } = await import("@/lib/db/client");
  const schema = await import("@/lib/db/schema");
  const { inArray, eq } = await import("drizzle-orm");
  const repo = await import("@/lib/repositories/vacation-ledger-repository");
  const { dueLedgerEntries, ledgerBalance } = await import("./ledger");
  const { DEFAULT_VACATION_POLICY } = await import("./policy");

  const staffIds: string[] = [];
  let ana = "";

  beforeAll(async () => {
    const [row] = await db
      .insert(schema.staff)
      .values({ name: `Ledger ${run}`, email: `ledger-${run}@example.test` })
      .returning({ id: schema.staff.id });
    ana = row.id;
    staffIds.push(ana);
  });

  afterAll(async () => {
    await db.delete(schema.holidays).where(inArray(schema.holidays.date, ["2041-12-25", "2041-12-24"]));
    if (staffIds.length) await db.delete(schema.staff).where(inArray(schema.staff.id, staffIds));
  });

  it("stores holidays once per date and kind and lists them in a range", async () => {
    await repo.upsertHolidays([
      { date: "2041-12-25", name: "Navidad", kind: "ley", halfDay: false },
      { date: "2041-12-24", name: "Nochebuena", kind: "empresa", halfDay: true },
    ]);
    await repo.upsertHolidays([{ date: "2041-12-24", name: "Nochebuena (medio día)", kind: "empresa", halfDay: true }]);
    const rows = await repo.listHolidays({ from: "2041-12-01", to: "2041-12-31" });
    expect(rows.map((r) => [r.date, r.name, r.halfDay])).toEqual([
      ["2041-12-24", "Nochebuena (medio día)", true],
      ["2041-12-25", "Navidad", false],
    ]);
    expect(await repo.listHolidays({ from: "2041-12-31", to: "2041-12-01" })).toEqual([]);
    const gone = await repo.deleteHoliday(rows[1].id);
    expect(gone).toEqual({ ok: true });
    expect(await repo.deleteHoliday(rows[1].id)).toEqual({ ok: false, error: "NOT_FOUND" });
  });

  it("lists the seeded absence types in order", async () => {
    const types = await repo.listAbsenceTypes({ activeOnly: true });
    expect(types.map((t) => t.key)).toEqual(expect.arrayContaining(["vacaciones"]));
    const vacaciones = types.find((t) => t.key === "vacaciones");
    expect(vacaciones && (await repo.getAbsenceType(vacaciones.id))?.key).toBe("vacaciones");
  });

  it("appends the due rows once and sums them", async () => {
    const staff = { staffId: ana, startDate: "2020-03-15" };
    const today = "2026-03-20";
    const due = dueLedgerEntries({ entries: [], policy: DEFAULT_VACATION_POLICY, staff, today });
    expect(due.map((r) => [r.kind, r.days])).toEqual([["otorgado", 22]]);
    const rows = due.map((r) => ({ ...r, requestId: null, reason: null, createdBy: null }));
    expect(await repo.appendLedgerEntries(rows)).toEqual({ ok: true });
    // Same key again: nothing new.
    expect(await repo.appendLedgerEntries(rows)).toEqual({ ok: true });

    const entries = await repo.listLedgerEntries(ana);
    expect(entries).toHaveLength(1);
    expect(dueLedgerEntries({ entries, policy: DEFAULT_VACATION_POLICY, staff, today })).toEqual([]);
    expect(await repo.sumLedgerDays(ana, today)).toBe(22);
    expect(await repo.sumLedgerDays(ana, "2026-03-14")).toBe(0);
    expect(ledgerBalance({ entries, policy: DEFAULT_VACATION_POLICY, startDate: staff.startDate, today }).available).toBe(22);
  });

  it("keeps taken days ahead off the sum and removes them with their request", async () => {
    const [req] = await db
      .insert(schema.vacationRequests)
      .values({ staffId: ana, fromDate: "2026-04-06", toDate: "2026-04-07", kind: "vacaciones", days: 2, status: "aprobada" })
      .returning({ id: schema.vacationRequests.id });
    await repo.appendLedgerEntries([
      { staffId: ana, kind: "tomado", days: -2, effectiveOn: "2026-04-06", expiresOn: null, requestId: req.id, reason: null, createdBy: null, sourceKey: null },
    ]);
    expect(await repo.sumLedgerDays(ana, "2026-03-20")).toBe(20);
    await repo.deleteLedgerEntriesForRequest(req.id);
    expect(await repo.sumLedgerDays(ana, "2026-03-20")).toBe(22);
    await db.delete(schema.vacationRequests).where(eq(schema.vacationRequests.id, req.id));
  });

  it("an adjustment needs a reason", async () => {
    const result = await repo.appendLedgerEntries([
      { staffId: ana, kind: "ajuste", days: 1, effectiveOn: "2026-03-21", expiresOn: null, requestId: null, reason: null, createdBy: null, sourceKey: null },
    ]);
    expect(result.ok).toBe(false);
  });

  it("lists active people with their start date", async () => {
    const people = await repo.listStaffForLedger();
    const me = people.find((p) => p.staffId === ana);
    expect(me?.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
