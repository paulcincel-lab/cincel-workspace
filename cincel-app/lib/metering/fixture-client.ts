/** Fixture implementation of `MeteringClient` for tests and local dev (#1187): deterministic, no network. */
import type {
  BillingSummary,
  Invoice,
  InvoicePage,
  MeteringClient,
  MeteringPeriod,
  UsageRow,
} from "@/lib/metering/types";

export type FixtureData = {
  planName?: string | null;
  lineItems?: BillingSummary["lineItems"];
  invoices?: Invoice[];
  usage?: UsageRow[];
};

export function createFixtureMeteringClient(data: FixtureData = {}): MeteringClient {
  const lineItems = data.lineItems ?? [];
  const invoices = data.invoices ?? [];
  const usage = data.usage ?? [];
  return {
    async getBillingSummary(period: MeteringPeriod): Promise<BillingSummary> {
      return {
        period,
        planName: data.planName ?? null,
        totalMxn: lineItems.reduce((n, l) => n + l.amountMxn, 0),
        lineItems,
      };
    },
    async listInvoices(input): Promise<InvoicePage> {
      const start = input.cursor ? Number.parseInt(input.cursor, 10) || 0 : 0;
      const page = invoices.slice(start, start + input.limit);
      const next = start + input.limit;
      return { invoices: page, nextCursor: next < invoices.length ? String(next) : null };
    },
    async getUsage(input): Promise<UsageRow[]> {
      return usage.filter((r) => (!r.day || (r.day >= input.from && r.day <= input.to)));
    },
  };
}
