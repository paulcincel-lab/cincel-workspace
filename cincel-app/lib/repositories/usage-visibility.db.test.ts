// @vitest-environment node
/**
 * Per-person usage visibility overrides against a real Postgres (#1190).
 * Runs only when TEST_DATABASE_URL points at a migrated database.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("usage visibility overrides (test DB)", async () => {
  const { eq } = await import("drizzle-orm");
  const { db } = await import("@/lib/db/client");
  const { staff } = await import("@/lib/db/schema");
  const repo = await import("./metering-repository");

  const staffId = randomUUID();
  beforeAll(async () => {
    await db.insert(staff).values({ id: staffId, name: `Visibility ${staffId.slice(0, 6)}` } as typeof staff.$inferInsert);
  });

  afterAll(async () => {
    await db.delete(staff).where(eq(staff.id, staffId));
  });

  it("defaults to hereda, stores siempre and nunca, and hereda removes the row", async () => {
    expect(await repo.getUsageVisibilityOverride(staffId)).toBe("hereda");
    expect(await repo.setUsageVisibilityOverride(staffId, "siempre")).toEqual({ ok: true });
    expect(await repo.getUsageVisibilityOverride(staffId)).toBe("siempre");
    expect(await repo.setUsageVisibilityOverride(staffId, "nunca")).toEqual({ ok: true });
    expect(await repo.getUsageVisibilityOverride(staffId)).toBe("nunca");
    expect((await repo.listUsageVisibilityOverrides()).find((o) => o.staffId === staffId)?.override).toBe("nunca");
    expect(await repo.setUsageVisibilityOverride(staffId, "hereda")).toEqual({ ok: true });
    expect(await repo.getUsageVisibilityOverride(staffId)).toBe("hereda");
  });

  it("counts a person's assistant conversations only", async () => {
    expect(await repo.countAssistantThreadsInPeriod({ staffId, from: "2031-01-01", to: "2031-01-31" })).toBe(0);
  });
});
