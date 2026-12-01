"use server";

import { toActionResult } from "@/lib/actions/action-result";
import { createRateLimiter } from "@/lib/auth/rate-limit";
import { canViewBilling } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { monthPeriod } from "@/lib/billing/format";
import { getMeteringClient, isMeteringConfigured } from "@/lib/metering/client";
import { INVOICES_CACHE_PERIOD } from "@/lib/metering/reader";
import { BillingSummarySchema, InvoicePageSchema } from "@/lib/metering/schemas";
import { BILLING_INVOICES_LIMIT } from "@/lib/loaders/ajustes-facturacion";
import { upsertBillingSnapshot } from "@/lib/repositories/metering-repository";
import { localDate } from "@/lib/time-tracking/local-time";
import type { ActionResult } from "@/lib/types/schedule";

/**
 * Ajustes › Facturación writes (#1188). One action: it refreshes the cache of
 * the billing service's answers. Auth: `canViewBilling`, re-checked here.
 * Errors come back as `{ ok: false, error }`: `FORBIDDEN`, `DISABLED` (the
 * service is not configured), `RATE_LIMITED` (once a minute per person) and
 * `BILLING_UNAVAILABLE` (the service did not answer; the last snapshot stays).
 */

const refreshLimiter = createRateLimiter({ limit: 1, windowMs: 60_000 });

export type RefreshBillingResult = { refreshedAt: string };

/** Asks the service for the current month and the first page of invoices now, bypassing the 5 minute cache. */
export async function refreshBillingAction(): Promise<ActionResult<RefreshBillingResult>> {
  return toActionResult(refreshBilling);
}

async function refreshBilling(): Promise<RefreshBillingResult> {
  const user = await requireCapabilityUser();
  if (!canViewBilling(user)) throw new Error("FORBIDDEN: billing");
  if (!isMeteringConfigured()) throw new Error("DISABLED");
  if (!refreshLimiter.hit(user.member.id).allowed) throw new Error("RATE_LIMITED");

  const period = monthPeriod(localDate(new Date()));
  const client = getMeteringClient();
  let summary;
  let page;
  try {
    [summary, page] = await Promise.all([
      client.getBillingSummary(period).then((value) => BillingSummarySchema.parse(value)),
      client.listInvoices({ limit: BILLING_INVOICES_LIMIT }).then((value) => InvoicePageSchema.parse(value)),
    ]);
  } catch {
    throw new Error("BILLING_UNAVAILABLE");
  }

  await Promise.all([
    upsertBillingSnapshot({ period, payload: { summary }, status: "ok" }),
    upsertBillingSnapshot({ period: INVOICES_CACHE_PERIOD, payload: { page }, status: "ok" }),
  ]);
  return { refreshedAt: new Date().toISOString() };
}
