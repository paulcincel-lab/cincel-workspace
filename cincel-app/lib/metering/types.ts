/**
 * Consumo contracts (#1187, #1190, #1191): types shared by the metering
 * client, the repositories, the admin screens and Mi consumo. Plain types,
 * client-safe. The billing and metering service is the source of truth;
 * Cincel queries it from the server only.
 */

/** The features usage is reported by (`usage_daily.feature`). */
export const USAGE_FEATURES = ["asistente", "correo", "resumenes", "importacion"] as const;
export type UsageFeature = (typeof USAGE_FEATURES)[number];

export const USAGE_FEATURE_LABEL: Record<UsageFeature, string> = {
  asistente: "Asistente",
  correo: "Correo",
  resumenes: "Resúmenes",
  importacion: "Importación",
};

/** An inclusive ISO date range (`YYYY-MM-DD`). */
export type MeteringPeriod = { from: string; to: string };

/** Freshness of a service answer: `ok` fresh, `stale` the last snapshot because the service failed, `error` nothing to show. */
export type MeteringStatus = "ok" | "stale" | "error";

/** What every read of the client returns: the data plus how fresh it is (the UI shows "sin conexión" when stale). */
export type MeteringResult<T> = {
  status: MeteringStatus;
  /** ISO timestamp of the answer (the snapshot's `fetched_at` when stale); null when there is none. */
  fetchedAt: string | null;
  data: T;
};

export type BillingLineItem = {
  label: string;
  quantity: number | null;
  amountMxn: number;
};

export type BillingSummary = {
  period: MeteringPeriod;
  planName: string | null;
  totalMxn: number;
  lineItems: BillingLineItem[];
};

export type Invoice = {
  id: string;
  issuedOn: string;
  totalMxn: number;
  status: "pagada" | "pendiente" | "vencida";
  /** A link out to the service: Cincel stores no card or tax data. */
  url: string | null;
};

export type InvoicePage = {
  invoices: Invoice[];
  nextCursor: string | null;
};

export type UsageGroupBy = "staff" | "feature" | "model" | "day";

/** One aggregated usage row; the grouped-by fields are set, the others are null. */
export type UsageRow = {
  day: string | null;
  /** Cincel's `staff.id`, mapped from the service's stable key. */
  staffId: string | null;
  feature: UsageFeature | null;
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  costMxn: number;
};

/**
 * The client of the billing and metering service. Server-only: one HTTP
 * implementation and one fixture implementation for tests and local dev.
 * Responses are validated with zod before they are stored.
 */
export interface MeteringClient {
  getBillingSummary(period: MeteringPeriod): Promise<BillingSummary>;
  listInvoices(input: { limit: number; cursor?: string }): Promise<InvoicePage>;
  getUsage(input: MeteringPeriod & { groupBy: UsageGroupBy[] }): Promise<UsageRow[]>;
}

// ── Visibility of one's own usage (#1190) ───────────────────────────────────

/** Who can see their own usage: nadie (admins only, the default), the whole team, some roles or some people. */
export type UsageVisibilityMode = "nadie" | "todo_el_equipo" | "por_rol" | "por_persona";

/** What they see: only tokens, or tokens and an estimated cost. */
export type UsageVisibilityDetail = "tokens" | "tokens_y_costo";

/** `staff_usage_visibility` plus "Hereda del rol" (no row). */
export type UsageVisibilityOverride = "hereda" | "siempre" | "nunca";

/** `app_settings('usage_visibility')`. */
export type UsageVisibilityPolicy = {
  mode: UsageVisibilityMode;
  /** Official roles allowed when `mode = "por_rol"`; Administrador is always on. */
  roles: string[];
  detail: UsageVisibilityDetail;
  /** "Mostrar su límite personal". */
  showPersonalLimit: boolean;
};

// ── Limits (#1191) ──────────────────────────────────────────────────────────

/** A monthly token limit: `staffId = null` is the workspace's. */
export type UsageLimit = {
  id: string;
  staffId: string | null;
  monthlyTokens: number;
  /** Percentages of the limit that raise an alert (80 and 100 by default). */
  alertAt: number[];
  stopOnLimit: boolean;
};

export type UsageLimitInput = {
  staffId: string | null;
  monthlyTokens: number;
  alertAt?: number[];
  stopOnLimit?: boolean;
};

/** A month's usage against its limit. */
export type UsageVsLimit = {
  month: string;
  staffId: string | null;
  usedTokens: number;
  limitTokens: number | null;
  /** 0 to 100 and beyond; null without a limit. */
  usedPct: number | null;
  /** Thresholds already notified this month. */
  notifiedAt: number[];
};

/** Dedupe key of a threshold notification (`notifications.dedupe_key`): one per threshold per month. */
export function usageLimitDedupeKey(scope: string | null, month: string, threshold: number): string {
  return `consumo_limite:${scope ?? "workspace"}:${month}:${threshold}`;
}

// ── Stored rows (repositories) ──────────────────────────────────────────────

export type BillingSnapshot = {
  id: string;
  period: MeteringPeriod;
  payload: Record<string, unknown>;
  fetchedAt: string;
  status: MeteringStatus;
};

export type UsageDailyInput = {
  day: string;
  staffId: string;
  feature: UsageFeature;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costMxn: number;
};

/** A stored `usage_daily` row. */
export type UsageDailyRow = UsageDailyInput & { id: string };
