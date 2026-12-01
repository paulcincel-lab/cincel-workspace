import "server-only";

import type { BillingSummary, InvoicePage, MeteringClient, UsageRow } from "@/lib/metering/types";
import { stubDefault } from "@/lib/stubs";

/**
 * The metering client (#1187), server-only: `METERING_BASE_URL` and
 * `METERING_API_TOKEN` never reach the browser. Stub (#1187 owns the body):
 * every read returns an empty answer without calling the service. The real
 * client reads the Postgres cache first, calls the service over HTTPS when it
 * is older than 5 minutes and falls back to the last snapshot as `stale`.
 */
export function getMeteringClient(): MeteringClient {
  return {
    async getBillingSummary(period): Promise<BillingSummary> {
      return stubDefault({ period, planName: null, totalMxn: 0, lineItems: [] }, period);
    },
    async listInvoices(input): Promise<InvoicePage> {
      return stubDefault({ invoices: [], nextCursor: null }, input);
    },
    async getUsage(input): Promise<UsageRow[]> {
      return stubDefault([], input);
    },
  };
}
