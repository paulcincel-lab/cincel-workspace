// @vitest-environment node
/**
 * The metering client (#1187): config, HTTP client (timeout, retry, zod),
 * fixture client, cache TTL and stale fallback, usage aggregation,
 * reconciliation and the sync-metering job. No network, no database.
 */
import { describe, expect, it, vi } from "vitest";

import { runSyncMetering, syncMeteringDue, syncMeteringRange } from "@/lib/cron/jobs/sync-metering";
import { parseUsageRows } from "@/lib/metering/adapter";
import { isMeteringConfigured, readMeteringConfig } from "@/lib/metering/config";
import { createFixtureMeteringClient } from "@/lib/metering/fixture-client";
import { createHttpMeteringClient } from "@/lib/metering/http-client";
import { findUsageGaps } from "@/lib/metering/reconcile";
import { aggregateUsage, createMeteringReader, type MeteringStore } from "@/lib/metering/reader";
import type { BillingSnapshot, BillingSummary, MeteringClient, UsageDailyRow } from "@/lib/metering/types";

const period = { from: "2026-12-01", to: "2026-12-31" };
const summary: BillingSummary = { period, planName: "Equipo", totalMxn: 100, lineItems: [{ label: "Asientos", quantity: 3, amountMxn: 100 }] };

function memoryStore(initial: BillingSnapshot | null = null, usage: UsageDailyRow[] = [], updated: string | null = null) {
  let snap = initial;
  const store: MeteringStore = {
    getSnapshot: async () => snap,
    saveSnapshot: async (input) => {
      snap = { id: "s", period: input.period, payload: input.payload, fetchedAt: new Date().toISOString(), status: input.status };
    },
    listUsage: async () => usage,
    latestUsageUpdate: async () => updated,
  };
  return { store, get: () => snap };
}

const failing: MeteringClient = {
  getBillingSummary: async () => {
    throw new Error("down");
  },
  listInvoices: async () => {
    throw new Error("down");
  },
  getUsage: async () => {
    throw new Error("down");
  },
};

describe("config", () => {
  it("is optional: unset means not configured", () => {
    expect(readMeteringConfig({})).toBeNull();
    expect(isMeteringConfigured({ METERING_BASE_URL: "https://x" })).toBe(false);
    expect(readMeteringConfig({ METERING_BASE_URL: "https://x/", METERING_API_TOKEN: "t" })).toEqual({ baseUrl: "https://x", token: "t" });
  });
});

describe("http client", () => {
  const config = { baseUrl: "https://svc", token: "secret" };
  const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

  it("validates answers with zod and sends the token as a header", async () => {
    const fetchMock = vi.fn(async () => ok(summary));
    const client = createHttpMeteringClient({ config, staffIdByKey: () => null, fetch: fetchMock as unknown as typeof fetch });
    expect(await client.getBillingSummary(period)).toEqual(summary);
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).not.toContain("secret");
    expect((call[1].headers as Record<string, string>).authorization).toBe("Bearer secret");
    const bad = createHttpMeteringClient({ config, staffIdByKey: () => null, fetch: (async () => ok({ nope: 1 })) as unknown as typeof fetch });
    await expect(bad.getBillingSummary(period)).rejects.toThrow();
  });

  it("retries once on a 5xx and gives up after that", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(ok(summary));
    const client = createHttpMeteringClient({ config, staffIdByKey: () => null, fetch: fetchMock as unknown as typeof fetch, retryDelayMs: 0 });
    expect(await client.getBillingSummary(period)).toEqual(summary);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const down = vi.fn(async () => new Response("", { status: 500 }));
    const c2 = createHttpMeteringClient({ config, staffIdByKey: () => null, fetch: down as unknown as typeof fetch, retryDelayMs: 0 });
    await expect(c2.getBillingSummary(period)).rejects.toThrow();
    expect(down).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 4xx", async () => {
    const f = vi.fn(async () => new Response("", { status: 401 }));
    const c = createHttpMeteringClient({ config, staffIdByKey: () => null, fetch: f as unknown as typeof fetch, retryDelayMs: 0 });
    await expect(c.getBillingSummary(period)).rejects.toThrow();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("maps the person key to staff.id and drops unknown people", () => {
    const raw = {
      rows: [
        { day: "2026-12-01", staff: "Ana@Cincel.mx", feature: "asistente", model: "m", inputTokens: 1, outputTokens: 2, costMxn: 0.5 },
        { day: "2026-12-01", staff: "nadie@x.com", feature: "asistente", model: "m", inputTokens: 1, outputTokens: 2, costMxn: 0.5 },
      ],
    };
    const { rows, unmapped } = parseUsageRows(raw, (k) => (k === "Ana@Cincel.mx" ? "s1" : null));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.staffId).toBe("s1");
    expect(unmapped).toBe(1);
  });
});

describe("fixture client", () => {
  it("is deterministic and paginates invoices", async () => {
    const invoices = [1, 2, 3].map((n) => ({ id: `i${n}`, issuedOn: "2026-12-01", totalMxn: n, status: "pagada" as const, url: null }));
    const c = createFixtureMeteringClient({ invoices, lineItems: summary.lineItems });
    expect((await c.getBillingSummary(period)).totalMxn).toBe(100);
    const first = await c.listInvoices({ limit: 2 });
    expect(first.invoices).toHaveLength(2);
    expect((await c.listInvoices({ limit: 2, cursor: first.nextCursor! })).nextCursor).toBeNull();
  });
});

describe("reader cache and stale fallback", () => {
  const fresh = (iso: string): BillingSnapshot => ({ id: "s", period, payload: { summary }, fetchedAt: iso, status: "ok" });

  it("serves a snapshot younger than 5 minutes without calling the service", async () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const remote = { ...failing, getBillingSummary: vi.fn() };
    const { store } = memoryStore(fresh("2026-12-01T11:57:00Z"));
    const r = await createMeteringReader({ remote, store, now: () => now }).getBillingSummary(period);
    expect(r.status).toBe("ok");
    expect(remote.getBillingSummary).not.toHaveBeenCalled();
  });

  it("refreshes an older snapshot and stores the answer", async () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const remote = createFixtureMeteringClient({ lineItems: summary.lineItems, planName: "Equipo" });
    const m = memoryStore(fresh("2026-12-01T11:00:00Z"));
    const r = await createMeteringReader({ remote, store: m.store, now: () => now }).getBillingSummary(period);
    expect(r.status).toBe("ok");
    expect(r.fetchedAt).toBe(now.toISOString());
    expect(m.get()?.status).toBe("ok");
  });

  it("returns the last snapshot as stale when the service fails or is not configured", async () => {
    const now = new Date("2026-12-01T12:00:00Z");
    const m = memoryStore(fresh("2026-12-01T10:00:00Z"));
    for (const remote of [failing, null]) {
      const r = await createMeteringReader({ remote, store: m.store, now: () => now }).getBillingSummary(period);
      expect(r).toMatchObject({ status: "stale", fetchedAt: "2026-12-01T10:00:00Z" });
      expect(r.data.totalMxn).toBe(100);
    }
  });

  it("reports error with an empty answer when there is nothing cached", async () => {
    const r = await createMeteringReader({ remote: failing, store: memoryStore().store }).getBillingSummary(period);
    expect(r).toMatchObject({ status: "error", fetchedAt: null });
    expect(r.data.lineItems).toEqual([]);
  });

  it("falls back to usage_daily for usage when the service fails", async () => {
    const rows: UsageDailyRow[] = [
      { id: "1", day: "2026-12-01", staffId: "a", feature: "asistente", model: "m", inputTokens: 10, outputTokens: 5, costMxn: 1 },
      { id: "2", day: "2026-12-02", staffId: "a", feature: "correo", model: "m", inputTokens: 1, outputTokens: 1, costMxn: 1 },
    ];
    const { store } = memoryStore(null, rows, "2026-12-02T10:00:00Z");
    const r = await createMeteringReader({ remote: failing, store }).getUsage({ ...period, groupBy: ["staff"] });
    expect(r.status).toBe("stale");
    expect(r.fetchedAt).toBe("2026-12-02T10:00:00Z");
    expect(r.data).toHaveLength(1);
    expect(r.data[0]).toMatchObject({ staffId: "a", inputTokens: 11, outputTokens: 6, day: null });
    expect((await createMeteringReader({ remote: failing, store: memoryStore().store }).getUsage({ ...period, groupBy: [] })).status).toBe("error");
  });

  it("aggregates by the requested dimensions", () => {
    const rows: UsageDailyRow[] = [
      { id: "1", day: "d1", staffId: "a", feature: "asistente", model: "m", inputTokens: 1, outputTokens: 1, costMxn: 1 },
      { id: "2", day: "d2", staffId: "a", feature: "asistente", model: "m", inputTokens: 1, outputTokens: 1, costMxn: 1 },
    ];
    expect(aggregateUsage(rows, ["day"])).toHaveLength(2);
    expect(aggregateUsage(rows, ["feature"])[0]).toMatchObject({ inputTokens: 2, costMxn: 2 });
  });
});

describe("reconciliation", () => {
  it("flags only large gaps", () => {
    expect(findUsageGaps([{ day: "d", tokens: 100_000 }], [{ day: "d", tokens: 95_000 }])).toEqual([]);
    expect(findUsageGaps([{ day: "d", tokens: 100_000 }], [{ day: "d", tokens: 10_000 }])).toHaveLength(1);
    expect(findUsageGaps([{ day: "d", tokens: 500 }], [])).toEqual([]);
  });
});

describe("sync-metering job", () => {
  const ctx = { db: {} as never, now: new Date("2026-12-01T18:00:00Z"), traceId: "t", budgetMs: 50_000 };
  const usage = [
    { day: "2026-12-01", staffId: "a", feature: "asistente" as const, model: "m", inputTokens: 1, outputTokens: 2, costMxn: 1 },
    { day: "2026-12-01", staffId: null, feature: "asistente" as const, model: "m", inputTokens: 1, outputTokens: 2, costMxn: 1 },
  ];

  it("is due hourly only when configured", () => {
    expect(syncMeteringDue(ctx.now, "tz", () => false)).toEqual({ run: false });
    const a = syncMeteringDue(new Date("2026-12-01T18:00:00Z"), "tz", () => true);
    const b = syncMeteringDue(new Date("2026-12-01T18:59:00Z"), "tz", () => true);
    expect(a.windowKey).toBe(b.windowKey);
    expect(syncMeteringDue(new Date("2026-12-01T19:00:00Z"), "tz", () => true).windowKey).not.toBe(a.windowKey);
    expect(syncMeteringRange(ctx.now)).toEqual({ from: "2026-11-29", to: "2026-12-01" });
  });

  it("does nothing when not configured", async () => {
    const upsert = vi.fn();
    expect(await runSyncMetering(ctx, { configured: () => false, upsert })).toEqual({ count: 0 });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("imports complete rows through the upsert, twice with the same input", async () => {
    const upsert = vi.fn(async () => ({ ok: true as const }));
    const client = createFixtureMeteringClient({ usage });
    const deps = { configured: () => true, client, upsert };
    expect(await runSyncMetering(ctx, deps)).toEqual({ count: 1 });
    expect(await runSyncMetering(ctx, deps)).toEqual({ count: 1 });
    expect(upsert.mock.calls[0]).toEqual(upsert.mock.calls[1]);
  });

  it("logs and imports nothing when the service fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const upsert = vi.fn();
    expect(await runSyncMetering(ctx, { configured: () => true, client: failing, upsert })).toEqual({ count: 0 });
    expect(upsert).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("warns on a large reconciliation gap at 03:00 local", async () => {
    const warn = vi.fn();
    const at3 = { ...ctx, now: new Date("2026-12-01T09:00:00Z") };
    await runSyncMetering(at3, {
      configured: () => true,
      client: createFixtureMeteringClient({ usage: [] }),
      upsert: async () => ({ ok: true }),
      listUsage: async () => [
        { id: "1", day: "2026-11-30", staffId: "a", feature: "asistente", model: "m", inputTokens: 50_000, outputTokens: 0, costMxn: 0 },
      ],
      sumLocal: async () => [{ day: "2026-11-30", tokens: 1_000 }],
      warn,
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
