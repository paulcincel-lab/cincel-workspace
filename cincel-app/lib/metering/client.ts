import "server-only";

import { isMeteringConfigured, readMeteringConfig } from "@/lib/metering/config";
import { staffKeyOf } from "@/lib/metering/adapter";
import { createHttpMeteringClient } from "@/lib/metering/http-client";
import { createMeteringReader, type MeteringReader } from "@/lib/metering/reader";
import {
  getLatestBillingSnapshot,
  latestUsageDailyUpdate,
  listStaffIdsByEmail,
  listUsageDaily,
  upsertBillingSnapshot,
} from "@/lib/repositories/metering-repository";
import type { BillingSummary, InvoicePage, MeteringClient, UsageRow } from "@/lib/metering/types";

export { isMeteringConfigured };

/**
 * The metering client (#1187), server-only: `METERING_BASE_URL` and
 * `METERING_API_TOKEN` never reach the browser. With either unset the client
 * is "not configured" (`isMeteringConfigured()` is false) and every read
 * answers empty without calling anything. Configured, it talks to the service
 * over HTTPS (5 s timeout, one retry); the Postgres cache and the stale
 * fallback live in `getMeteringReader()`.
 */
export function getMeteringClient(): MeteringClient {
  const config = readMeteringConfig();
  if (!config) {
    return {
      async getBillingSummary(period): Promise<BillingSummary> {
        return { period, planName: null, totalMxn: 0, lineItems: [] };
      },
      async listInvoices(): Promise<InvoicePage> {
        return { invoices: [], nextCursor: null };
      },
      async getUsage(): Promise<UsageRow[]> {
        return [];
      },
    };
  }
  const plain = createHttpMeteringClient({ config, staffIdByKey: () => null });
  return {
    getBillingSummary: (period) => plain.getBillingSummary(period),
    listInvoices: (input) => plain.listInvoices(input),
    async getUsage(input) {
      // The person key maps to `staff.id` through the staff email.
      const byEmail = await listStaffIdsByEmail();
      const http = createHttpMeteringClient({
        config,
        staffIdByKey: (key) => byEmail.get(staffKeyOf(key)) ?? null,
        onUnmapped: (count) => console.warn(JSON.stringify({ event: "metering.unmapped_staff", count })),
      });
      return http.getUsage(input);
    },
  };
}

/** Reads with the Postgres cache (5 min) and the `stale` fallback; what the Server Actions of Facturación and Consumo call. */
export function getMeteringReader(): MeteringReader {
  return createMeteringReader({
    remote: isMeteringConfigured() ? getMeteringClient() : null,
    store: {
      getSnapshot: getLatestBillingSnapshot,
      saveSnapshot: (input) => upsertBillingSnapshot(input),
      listUsage: listUsageDaily,
      latestUsageUpdate: latestUsageDailyUpdate,
    },
  });
}
