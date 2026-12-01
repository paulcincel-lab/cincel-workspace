/**
 * The HTTP implementation of `MeteringClient` (#1187). 5 s timeout per call
 * and at most one retry with backoff on network errors, timeouts and 5xx/429.
 * Answers are validated with zod. The token is sent in a header and never
 * logged. Wire details live in `adapter.ts`.
 */
import "server-only";

import {
  authHeaders,
  billingSummaryQuery,
  invoicesQuery,
  METERING_PATHS,
  parseBillingSummary,
  parseInvoicePage,
  parseUsageRows,
  usageQuery,
} from "@/lib/metering/adapter";
import { METERING_TIMEOUT_MS, type MeteringConfig } from "@/lib/metering/config";
import type { MeteringClient } from "@/lib/metering/types";

export class MeteringHttpError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "MeteringHttpError";
  }
}

export type HttpClientDeps = {
  config: MeteringConfig;
  /** `staff.id` of a service person key, or null. */
  staffIdByKey: (key: string) => string | null;
  fetch?: typeof fetch;
  timeoutMs?: number;
  retryDelayMs?: number;
  onUnmapped?: (count: number) => void;
};

export function createHttpMeteringClient(deps: HttpClientDeps): MeteringClient {
  const doFetch = deps.fetch ?? fetch;
  const timeoutMs = deps.timeoutMs ?? METERING_TIMEOUT_MS;
  const retryDelayMs = deps.retryDelayMs ?? 400;

  async function attempt(url: string): Promise<unknown> {
    let res: Response;
    try {
      res = await doFetch(url, {
        method: "GET",
        headers: authHeaders(deps.config.token),
        signal: AbortSignal.timeout(timeoutMs),
        cache: "no-store",
      });
    } catch {
      throw new MeteringHttpError("metering request failed", null);
    }
    if (!res.ok) throw new MeteringHttpError(`metering responded ${res.status}`, res.status);
    try {
      return await res.json();
    } catch {
      throw new MeteringHttpError("metering answer is not JSON", res.status);
    }
  }

  const retryable = (e: unknown) =>
    e instanceof MeteringHttpError && (e.status === null || e.status >= 500 || e.status === 429);

  async function get(path: string, query: URLSearchParams): Promise<unknown> {
    const url = `${deps.config.baseUrl}${path}?${query.toString()}`;
    try {
      return await attempt(url);
    } catch (e) {
      if (!retryable(e)) throw e;
      await new Promise((r) => setTimeout(r, retryDelayMs));
      return attempt(url);
    }
  }

  return {
    async getBillingSummary(period) {
      return parseBillingSummary(await get(METERING_PATHS.billingSummary, billingSummaryQuery(period)));
    },
    async listInvoices(input) {
      return parseInvoicePage(await get(METERING_PATHS.invoices, invoicesQuery(input)));
    },
    async getUsage(input) {
      const { rows, unmapped } = parseUsageRows(await get(METERING_PATHS.usage, usageQuery(input)), deps.staffIdByKey);
      if (unmapped > 0) deps.onUnmapped?.(unmapped);
      return rows;
    },
  };
}
