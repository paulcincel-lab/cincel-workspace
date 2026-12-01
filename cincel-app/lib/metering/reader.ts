/**
 * The cache and stale-fallback logic of the metering client (#1187), with
 * injected dependencies so it is testable without a database or a service.
 *
 * Reads go to the Postgres cache first. Older than 5 minutes (or missing),
 * they call the service, store the answer and return it. When the service
 * fails (or is not configured) the last snapshot is returned as `stale` with
 * its `fetchedAt`; without any snapshot the status is `error` with an empty
 * answer. Usage is served from `usage_daily`, which the hourly job fills.
 */
import { METERING_CACHE_TTL_MS } from "@/lib/metering/config";
import { BillingSummarySchema, InvoicePageSchema } from "@/lib/metering/schemas";
import type {
  BillingSnapshot,
  BillingSummary,
  InvoicePage,
  MeteringClient,
  MeteringPeriod,
  MeteringResult,
  UsageDailyRow,
  UsageGroupBy,
  UsageRow,
} from "@/lib/metering/types";

/** The invoices' first page is cached as a snapshot under this reserved period. */
export const INVOICES_CACHE_PERIOD: MeteringPeriod = { from: "1970-01-01", to: "1970-01-01" };

export type MeteringStore = {
  getSnapshot(period: MeteringPeriod): Promise<BillingSnapshot | null>;
  saveSnapshot(input: { period: MeteringPeriod; payload: Record<string, unknown>; status: "ok" | "stale" | "error" }): Promise<unknown>;
  listUsage(input: { from: string; to: string }): Promise<UsageDailyRow[]>;
  latestUsageUpdate(input: { from: string; to: string }): Promise<string | null>;
};

export type MeteringReaderDeps = {
  /** The service client, or null when it isn't configured. */
  remote: MeteringClient | null;
  store: MeteringStore;
  now?: () => Date;
  ttlMs?: number;
};

export type MeteringReader = {
  getBillingSummary(period: MeteringPeriod): Promise<MeteringResult<BillingSummary>>;
  listInvoices(input: { limit: number; cursor?: string }): Promise<MeteringResult<InvoicePage>>;
  getUsage(input: MeteringPeriod & { groupBy: UsageGroupBy[] }): Promise<MeteringResult<UsageRow[]>>;
};

/** Groups stored usage rows by the requested dimensions (the others come out null). */
export function aggregateUsage(rows: UsageDailyRow[], groupBy: UsageGroupBy[]): UsageRow[] {
  const groups = new Map<string, UsageRow>();
  for (const r of rows) {
    const day = groupBy.includes("day") ? r.day : null;
    const staffId = groupBy.includes("staff") ? r.staffId : null;
    const feature = groupBy.includes("feature") ? r.feature : null;
    const model = groupBy.includes("model") ? r.model : null;
    const key = [day, staffId, feature, model].join("|");
    const g = groups.get(key);
    if (g) {
      g.inputTokens += r.inputTokens;
      g.outputTokens += r.outputTokens;
      g.costMxn += r.costMxn;
    } else {
      groups.set(key, { day, staffId, feature, model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costMxn: r.costMxn });
    }
  }
  return [...groups.values()];
}

export function createMeteringReader(deps: MeteringReaderDeps): MeteringReader {
  const now = deps.now ?? (() => new Date());
  const ttl = deps.ttlMs ?? METERING_CACHE_TTL_MS;
  const isFresh = (s: BillingSnapshot) => s.status === "ok" && now().getTime() - new Date(s.fetchedAt).getTime() < ttl;

  return {
    async getBillingSummary(period) {
      const parsed = (await deps.store.getSnapshot(period).catch(() => null)) ?? null;
      const cached = parsed ? BillingSummarySchema.safeParse(parsed.payload.summary) : null;
      const snapshot = parsed && cached?.success ? { snapshot: parsed, summary: cached.data } : null;
      if (snapshot && isFresh(snapshot.snapshot)) {
        return { status: "ok", fetchedAt: snapshot.snapshot.fetchedAt, data: snapshot.summary };
      }
      if (deps.remote) {
        try {
          const summary = BillingSummarySchema.parse(await deps.remote.getBillingSummary(period));
          await deps.store.saveSnapshot({ period, payload: { summary }, status: "ok" }).catch(() => null);
          return { status: "ok", fetchedAt: now().toISOString(), data: summary };
        } catch {
          // fall through to the last snapshot
        }
      }
      if (snapshot) return { status: "stale", fetchedAt: snapshot.snapshot.fetchedAt, data: snapshot.summary };
      return { status: "error", fetchedAt: null, data: { period, planName: null, totalMxn: 0, lineItems: [] } };
    },

    async listInvoices(input) {
      const empty: InvoicePage = { invoices: [], nextCursor: null };
      const firstPage = !input.cursor;
      let snapshot: { fetchedAt: string; status: BillingSnapshot["status"]; page: InvoicePage } | null = null;
      if (firstPage) {
        const row = await deps.store.getSnapshot(INVOICES_CACHE_PERIOD).catch(() => null);
        const page = row ? InvoicePageSchema.safeParse(row.payload.page) : null;
        if (row && page?.success) snapshot = { fetchedAt: row.fetchedAt, status: row.status, page: page.data };
        const n = snapshot?.page.invoices.length ?? 0;
        const covers = snapshot && n <= input.limit && (n === input.limit || snapshot.page.nextCursor === null);
        if (snapshot && covers && snapshot.status === "ok" && now().getTime() - new Date(snapshot.fetchedAt).getTime() < ttl) {
          return { status: "ok", fetchedAt: snapshot.fetchedAt, data: snapshot.page };
        }
      }
      if (deps.remote) {
        try {
          const page = InvoicePageSchema.parse(await deps.remote.listInvoices(input));
          if (firstPage) {
            await deps.store.saveSnapshot({ period: INVOICES_CACHE_PERIOD, payload: { page }, status: "ok" }).catch(() => null);
          }
          return { status: "ok", fetchedAt: now().toISOString(), data: page };
        } catch {
          // fall through to the last snapshot
        }
      }
      if (snapshot) {
        return {
          status: "stale",
          fetchedAt: snapshot.fetchedAt,
          data: {
            invoices: snapshot.page.invoices.slice(0, input.limit),
            nextCursor: snapshot.page.invoices.length > input.limit ? null : snapshot.page.nextCursor,
          },
        };
      }
      return { status: "error", fetchedAt: null, data: empty };
    },

    async getUsage(input) {
      if (deps.remote) {
        try {
          const rows = await deps.remote.getUsage(input);
          return { status: "ok", fetchedAt: now().toISOString(), data: rows };
        } catch {
          // fall through to the imported rows
        }
      }
      const range = { from: input.from, to: input.to };
      const [stored, updated] = await Promise.all([
        deps.store.listUsage(range).catch(() => [] as UsageDailyRow[]),
        deps.store.latestUsageUpdate(range).catch(() => null),
      ]);
      if (!updated) return { status: "error", fetchedAt: null, data: [] };
      return { status: "stale", fetchedAt: updated, data: aggregateUsage(stored, input.groupBy) };
    },
  };
}
