import "server-only";

import { METERING_TIMEOUT_MS, readMeteringConfig } from "@/lib/metering/config";
import { authHeaders } from "@/lib/metering/adapter";
import { getMeteringClient } from "@/lib/metering/client";

/**
 * The PDF of an invoice, proxied from the billing service (#1188). The caller
 * has already checked `canViewBilling`. The invoice is looked up in the
 * service's own list, its link must stay on the service's origin, and the
 * token is only ever sent from here: neither the token nor the service URL
 * reach the browser.
 */
export type InvoicePdf =
  | { ok: true; body: ArrayBuffer; filename: string }
  | { ok: false; reason: "not_found" | "unavailable" };

const PAGE_SIZE = 50;
const MAX_PAGES = 10;
const MAX_PDF_BYTES = 20 * 1024 * 1024;

/** The invoice link as an absolute URL on the service's origin, or null when it points elsewhere. */
export function resolveInvoiceUrl(url: string, baseUrl: string): string | null {
  try {
    const base = new URL(`${baseUrl.replace(/\/+$/, "")}/`);
    const resolved = new URL(url, base);
    return resolved.origin === base.origin ? resolved.toString() : null;
  } catch {
    return null;
  }
}

/** A file name safe for `Content-Disposition`. */
export function invoiceFilename(id: string): string {
  return `factura-${id.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 80)}.pdf`;
}

export async function fetchInvoicePdf(id: string): Promise<InvoicePdf> {
  const config = readMeteringConfig();
  if (!config) return { ok: false, reason: "unavailable" };

  let link: string | null = null;
  try {
    const client = getMeteringClient();
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES && !link; page += 1) {
      const result = await client.listInvoices({ limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) });
      const found = result.invoices.find((invoice) => invoice.id === id);
      if (found) {
        link = found.url ? resolveInvoiceUrl(found.url, config.baseUrl) : null;
        if (!link) return { ok: false, reason: "not_found" };
        break;
      }
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (!link) return { ok: false, reason: "not_found" };

  try {
    const res = await fetch(link, {
      headers: { ...authHeaders(config.token), accept: "application/pdf" },
      signal: AbortSignal.timeout(METERING_TIMEOUT_MS * 3),
      cache: "no-store",
      redirect: "error",
    });
    if (res.status === 404) return { ok: false, reason: "not_found" };
    if (!res.ok) return { ok: false, reason: "unavailable" };
    const body = await res.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > MAX_PDF_BYTES) return { ok: false, reason: "unavailable" };
    return { ok: true, body, filename: invoiceFilename(id) };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
