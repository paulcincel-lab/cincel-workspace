import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canViewBilling } from "@/lib/auth/permissions";
import { fillDailyCosts, monthPeriod, nextDay, projectPeriodCost, unitPrice } from "@/lib/billing/format";
import { getMeteringReader, isMeteringConfigured } from "@/lib/metering/client";
import { localDate } from "@/lib/time-tracking/local-time";
import type { AjustesFacturacionPageData } from "@/lib/types/billing";

export type { AjustesFacturacionPageData } from "@/lib/types/billing";

/** How many invoices the page lists. */
export const BILLING_INVOICES_LIMIT = 12;

/** The "Administrar en el servicio de facturación" link: an https URL from `BILLING_PORTAL_URL`, or null. */
export function billingPortalUrl(env: Record<string, string | undefined> = process.env): string | null {
  const raw = env.BILLING_PORTAL_URL?.trim();
  if (!raw) return null;
  try {
    return new URL(raw).protocol === "https:" ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Ajustes › Facturación: the current month's cost, the daily cost, the
 * breakdown and the invoices, all from the billing service through the
 * metering reader (Postgres cache, last snapshot when the service fails).
 * FORBIDDEN without `canViewBilling`. Nothing from the service's URL or token
 * reaches the result.
 */
export async function loadAjustesFacturacion(
  user: AuthenticatedUser,
  now: Date = new Date(),
): Promise<AjustesFacturacionPageData> {
  if (!canViewBilling(user)) throw new Error("FORBIDDEN: ajustes facturacion");

  const today = localDate(now);
  const period = monthPeriod(today);
  const base = {
    period,
    planName: null,
    costToDateMxn: 0,
    projectionMxn: 0,
    nextChargeOn: nextDay(period.to),
    daily: [],
    lines: [],
    totalMxn: 0,
    invoices: [],
    portalUrl: billingPortalUrl(),
  } satisfies Omit<AjustesFacturacionPageData, "connection" | "fetchedAt">;

  if (!isMeteringConfigured()) return { ...base, connection: "unconfigured", fetchedAt: null };

  const reader = getMeteringReader();
  const [summary, invoices, usage] = await Promise.all([
    reader.getBillingSummary(period),
    reader.listInvoices({ limit: BILLING_INVOICES_LIMIT }),
    reader.getUsage({ ...period, groupBy: ["day"] }),
  ]);

  const lines = summary.data.lineItems.map((item) => ({
    label: item.label,
    quantity: item.quantity,
    unitPriceMxn: unitPrice(item.amountMxn, item.quantity),
    amountMxn: item.amountMxn,
  }));

  return {
    ...base,
    connection: summary.status === "ok" ? "connected" : "offline",
    fetchedAt: summary.fetchedAt,
    planName: summary.data.planName,
    costToDateMxn: summary.data.totalMxn,
    projectionMxn: projectPeriodCost(summary.data.totalMxn, period, today),
    daily: fillDailyCosts(usage.data, period.from, today < period.to ? today : period.to),
    lines,
    totalMxn: summary.data.totalMxn,
    invoices: invoices.data.invoices.map((invoice) => ({
      id: invoice.id,
      issuedOn: invoice.issuedOn,
      totalMxn: invoice.totalMxn,
      status: invoice.status,
      hasPdf: invoice.url !== null,
    })),
  };
}
