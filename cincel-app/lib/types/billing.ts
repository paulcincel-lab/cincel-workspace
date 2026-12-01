/**
 * Page data of Ajustes › Facturación (#1188). Plain types, client-safe. What
 * is here is dehydrated into the page HTML: the service token and URL never
 * appear.
 */
import type { MeteringPeriod } from "@/lib/metering/types";

/**
 * `connected`: fresh answer. `offline`: the service failed (the last snapshot
 * is shown when there is one). `unconfigured`: the service is not set up.
 */
export type BillingConnection = "connected" | "offline" | "unconfigured";

export type BillingLineRow = {
  label: string;
  quantity: number | null;
  unitPriceMxn: number | null;
  amountMxn: number;
};

export type BillingInvoiceRow = {
  id: string;
  issuedOn: string;
  totalMxn: number;
  status: "pagada" | "pendiente" | "vencida";
  /** Whether the service has a PDF: the file is served by `/api/facturacion/facturas/<id>/pdf`. */
  hasPdf: boolean;
};

export type AjustesFacturacionPageData = {
  connection: BillingConnection;
  /** ISO timestamp of the data shown; null when there is none. */
  fetchedAt: string | null;
  period: MeteringPeriod;
  planName: string | null;
  costToDateMxn: number;
  projectionMxn: number;
  /** ISO date of the next charge (the day after the period closes). */
  nextChargeOn: string;
  daily: Array<{ day: string; costMxn: number }>;
  lines: BillingLineRow[];
  totalMxn: number;
  invoices: BillingInvoiceRow[];
  /** "Administrar en el servicio de facturación": null when not set. */
  portalUrl: string | null;
};
