// @vitest-environment node
/**
 * `usage_daily` upsert and billing snapshots against a real Postgres (#1187).
 * Runs only when TEST_DATABASE_URL points at a migrated database.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("metering repository (test DB)", async () => {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("@/lib/db/client");
  const { staff, usageDaily, billingSnapshots } = await import("@/lib/db/schema");
  const repo = await import("./metering-repository");

  const staffId = randomUUID();
  const day = "2031-03-01";
  const period = { from: "2031-03-01", to: "2031-03-31" };

  const { sql } = await import("drizzle-orm");
  beforeAll(async () => {
    await db.insert(staff).values({ id: staffId, name: `Metering ${staffId.slice(0, 6)}` } as typeof staff.$inferInsert);
  });

  afterAll(async () => {
    await db.delete(usageDaily).where(eq(usageDaily.staffId, staffId));
    await db.delete(staff).where(eq(staff.id, staffId));
    await db.delete(billingSnapshots).where(sql`${billingSnapshots.periodStart} = ${period.from}`);
  });

  it("upserts usage_daily without duplicating rows", async () => {
    const row = { day, staffId, feature: "asistente" as const, model: "m", inputTokens: 10, outputTokens: 5, costMxn: 1 };
    expect(await repo.upsertUsageDaily([row])).toEqual({ ok: true });
    expect(await repo.upsertUsageDaily([{ ...row, inputTokens: 20 }])).toEqual({ ok: true });
    const rows = await repo.listUsageDaily({ from: day, to: day, staffId });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.inputTokens).toBe(20);
  });

  it("stores and replaces the snapshot of a period", async () => {
    await repo.upsertBillingSnapshot({ period, payload: { a: 1 }, status: "ok" });
    await repo.upsertBillingSnapshot({ period, payload: { a: 2 }, status: "ok" });
    const snap = await repo.getLatestBillingSnapshot(period);
    expect(snap?.payload).toEqual({ a: 2 });
  });
});
