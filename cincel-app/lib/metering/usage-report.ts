/**
 * Ajustes › Consumo (#1189): the filters of the page (they live in the URL),
 * the shape of its report and the pure functions that turn the aggregated
 * `usage_daily` rows (the same `UsageRow` shape the metering service answers)
 * into that report. Nothing here reads the database or the browser, so the
 * numbers can be checked with fixtures. Client-safe.
 */
import { z } from "zod";

import { addDays } from "@/lib/time-tracking/local-time";
import {
  USAGE_FEATURES,
  USAGE_FEATURE_LABEL,
  type UsageFeature,
  type UsageLimit,
  type UsageRow,
  type UsageVisibilityOverride,
  type UsageVisibilityPolicy,
} from "@/lib/metering/types";

// ── Filters ─────────────────────────────────────────────────────────────────

export const CONSUMO_PERIODS = ["mes", "mes-anterior", "90d", "personalizado"] as const;
export type ConsumoPeriodKey = (typeof CONSUMO_PERIODS)[number];

export const CONSUMO_PERIOD_LABEL: Record<ConsumoPeriodKey, string> = {
  mes: "Este mes",
  "mes-anterior": "Mes anterior",
  "90d": "Últimos 90 días",
  personalizado: "Personalizado",
};

/** URL params of the page. */
export const CONSUMO_PARAMS = {
  periodo: "periodo",
  desde: "desde",
  hasta: "hasta",
  persona: "persona",
  funcion: "funcion",
  modelo: "modelo",
} as const;

/** The resolved filters: `from` and `to` are always set. */
export type ConsumoFilters = {
  periodo: ConsumoPeriodKey;
  from: string;
  to: string;
  staffId: string | null;
  feature: UsageFeature | null;
  model: string | null;
};

const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const UuidParam = z.string().uuid();

/** The filters as the actions receive them (already resolved). */
export const ConsumoFiltersSchema = z
  .object({
    periodo: z.enum(CONSUMO_PERIODS),
    from: IsoDate,
    to: IsoDate,
    staffId: UuidParam.nullable(),
    feature: z.enum(USAGE_FEATURES).nullable(),
    model: z.string().trim().min(1).max(120).nullable(),
  })
  .refine((f) => f.to >= f.from, { message: "to before from" })
  .refine((f) => daysBetween(f.from, f.to) <= MAX_RANGE_DAYS, { message: "range too long" });

/** A custom range cannot be longer than two years. */
export const MAX_RANGE_DAYS = 731;

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function firstOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function lastOfMonth(date: string): string {
  const [y, m] = date.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

function previousMonthStart(date: string): string {
  return firstOfMonth(addDays(firstOfMonth(date), -1));
}

/** The `from` and `to` of a preset, given today's local date. */
export function resolveConsumoPeriod(periodo: Exclude<ConsumoPeriodKey, "personalizado">, today: string): { from: string; to: string } {
  if (periodo === "mes") return { from: firstOfMonth(today), to: today };
  if (periodo === "mes-anterior") {
    const from = previousMonthStart(today);
    return { from, to: lastOfMonth(from) };
  }
  return { from: addDays(today, -89), to: today };
}

type ParamReader = { get(name: string): string | null };

/**
 * The filters of a URL. Anything missing or invalid falls back to the default
 * ("Este mes", everyone, every function, every model), so a stale link still
 * opens the page.
 */
export function parseConsumoFilters(params: ParamReader, today: string): ConsumoFilters {
  const rawPeriod = params.get(CONSUMO_PARAMS.periodo);
  let periodo: ConsumoPeriodKey = (CONSUMO_PERIODS as readonly string[]).includes(rawPeriod ?? "")
    ? (rawPeriod as ConsumoPeriodKey)
    : "mes";
  let range: { from: string; to: string };
  if (periodo === "personalizado") {
    const desde = IsoDate.safeParse(params.get(CONSUMO_PARAMS.desde));
    const hasta = IsoDate.safeParse(params.get(CONSUMO_PARAMS.hasta));
    if (desde.success && hasta.success && hasta.data >= desde.data && daysBetween(desde.data, hasta.data) <= MAX_RANGE_DAYS) {
      range = { from: desde.data, to: hasta.data };
    } else {
      periodo = "mes";
      range = resolveConsumoPeriod("mes", today);
    }
  } else {
    range = resolveConsumoPeriod(periodo, today);
  }
  const persona = UuidParam.safeParse(params.get(CONSUMO_PARAMS.persona));
  const funcion = params.get(CONSUMO_PARAMS.funcion);
  const modelo = (params.get(CONSUMO_PARAMS.modelo) ?? "").trim();
  return {
    periodo,
    ...range,
    staffId: persona.success ? persona.data : null,
    feature: (USAGE_FEATURES as readonly string[]).includes(funcion ?? "") ? (funcion as UsageFeature) : null,
    model: modelo && modelo.length <= 120 ? modelo : null,
  };
}

/** The query string of the filters (defaults are left out); the inverse of `parseConsumoFilters`. */
export function consumoFiltersToSearch(filters: ConsumoFilters): string {
  const search = new URLSearchParams();
  if (filters.periodo !== "mes") search.set(CONSUMO_PARAMS.periodo, filters.periodo);
  if (filters.periodo === "personalizado") {
    search.set(CONSUMO_PARAMS.desde, filters.from);
    search.set(CONSUMO_PARAMS.hasta, filters.to);
  }
  if (filters.staffId) search.set(CONSUMO_PARAMS.persona, filters.staffId);
  if (filters.feature) search.set(CONSUMO_PARAMS.funcion, filters.feature);
  if (filters.model) search.set(CONSUMO_PARAMS.modelo, filters.model);
  return search.toString();
}

// ── Report ──────────────────────────────────────────────────────────────────

export type ConsumoDayPoint = { day: string; inputTokens: number; outputTokens: number };

export type ConsumoFeatureRow = {
  feature: UsageFeature;
  label: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

export type ConsumoPersonRow = {
  staffId: string;
  name: string;
  puesto: string | null;
  inputTokens: number;
  outputTokens: number;
  costMxn: number;
  /** Share of the period's total tokens, 0 to 100 (one decimal). */
  pctOfTotal: number;
  /** The person's monthly limit; null without one. */
  personalLimitTokens: number | null;
  /** Their usage of the month against that limit, 0 and beyond; null without a limit. */
  personalUsedPct: number | null;
  /** Whether they can see their own usage today (#1190). */
  ownVisibility: boolean;
};

export type ConsumoLimitState = {
  /** `YYYY-MM` of the month the limit is measured in. */
  month: string;
  usedTokens: number;
  limitTokens: number | null;
  usedPct: number | null;
  stopOnLimit: boolean;
};

/** A limit that has reached one of its alert thresholds this month (the alerts themselves are #1191). */
export type ConsumoAlertState = {
  /** `null` is the workspace. */
  staffId: string | null;
  name: string;
  thresholdPct: number;
  usedPct: number;
};

export type ConsumoReport = {
  filters: ConsumoFilters;
  totals: { inputTokens: number; outputTokens: number; costMxn: number; activePeople: number };
  days: ConsumoDayPoint[];
  features: ConsumoFeatureRow[];
  people: ConsumoPersonRow[];
  limit: ConsumoLimitState;
  alerts: ConsumoAlertState[];
  options: { people: { id: string; name: string }[]; models: string[] };
};

/** One person's daily breakdown ("Ver detalle"). */
export type ConsumoPersonDetail = {
  staffId: string;
  name: string;
  rows: { day: string; inputTokens: number; outputTokens: number; costMxn: number }[];
};

export type StaffLabel = { id: string; name: string; puesto: string | null; role: string | null };

/** `"Ana Pérez"` → `"AP"`. */
export function initialsOf(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0]!.toLocaleUpperCase("es-MX"));
  return (letters.length > 1 ? letters[0]! + letters[letters.length - 1]! : (letters[0] ?? "")).slice(0, 2);
}

function pct(part: number, whole: number, decimals = 1): number {
  if (!(whole > 0)) return 0;
  const factor = 10 ** decimals;
  return Math.round((part / whole) * 100 * factor) / factor;
}

/** Every date from `from` to `to`, inclusive. */
export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to && out.length <= MAX_RANGE_DAYS; d = addDays(d, 1)) out.push(d);
  return out;
}

/** The day series, one point per day of the period (days without usage are zero). */
export function buildDaySeries(rows: UsageRow[], from: string, to: string): ConsumoDayPoint[] {
  const byDay = new Map<string, { i: number; o: number }>();
  for (const row of rows) {
    if (!row.day) continue;
    const acc = byDay.get(row.day) ?? { i: 0, o: 0 };
    acc.i += row.inputTokens;
    acc.o += row.outputTokens;
    byDay.set(row.day, acc);
  }
  return datesBetween(from, to).map((day) => ({
    day,
    inputTokens: byDay.get(day)?.i ?? 0,
    outputTokens: byDay.get(day)?.o ?? 0,
  }));
}

/** The feature breakdown in the canonical order; features without usage are left out. */
export function buildFeatureRows(rows: UsageRow[]): ConsumoFeatureRow[] {
  const out: ConsumoFeatureRow[] = [];
  for (const feature of USAGE_FEATURES) {
    let input = 0;
    let output = 0;
    for (const row of rows) {
      if (row.feature !== feature) continue;
      input += row.inputTokens;
      output += row.outputTokens;
    }
    if (input + output > 0) {
      out.push({ feature, label: USAGE_FEATURE_LABEL[feature], inputTokens: input, outputTokens: output, totalTokens: input + output });
    }
  }
  return out;
}

/**
 * Whether a person can see their own usage under the policy and their
 * override (`canSeeOwnUsage` of #1190 works on a session user; this one works
 * on the staff row the table lists). "Nunca" wins, then "Siempre", then
 * Administrador, then the policy.
 */
export function ownUsageVisible(
  person: { role: string | null },
  policy: UsageVisibilityPolicy,
  override: UsageVisibilityOverride,
): boolean {
  if (override === "nunca") return false;
  if (override === "siempre") return true;
  if (person.role === "Administrador") return true;
  if (policy.mode === "todo_el_equipo") return true;
  if (policy.mode === "por_rol") return person.role !== null && policy.roles.includes(person.role);
  return false;
}

export type ConsumoReportInput = {
  filters: ConsumoFilters;
  /** Aggregated by day, with the filters applied. */
  dayRows: UsageRow[];
  /** Aggregated by feature, with the filters applied. */
  featureRows: UsageRow[];
  /** Aggregated by person, with the filters applied. */
  staffRows: UsageRow[];
  /** Aggregated by person over the month the limit is measured in, no filters. */
  monthStaffRows: UsageRow[];
  staff: StaffLabel[];
  /** People and models with usage in the period, before the person, function and model filters. */
  optionStaffIds: string[];
  optionModels: string[];
  limits: UsageLimit[];
  policy: UsageVisibilityPolicy;
  overrides: Map<string, UsageVisibilityOverride>;
  /** `YYYY-MM` of the limit month. */
  month: string;
};

const sumTokens = (r: { inputTokens: number; outputTokens: number }) => r.inputTokens + r.outputTokens;

/** Builds the report of the page from the aggregated rows. */
export function buildConsumoReport(input: ConsumoReportInput): ConsumoReport {
  const staffById = new Map(input.staff.map((s) => [s.id, s]));
  const days = buildDaySeries(input.dayRows, input.filters.from, input.filters.to);
  const totalInput = days.reduce((a, d) => a + d.inputTokens, 0);
  const totalOutput = days.reduce((a, d) => a + d.outputTokens, 0);
  const totalCost = input.dayRows.reduce((a, r) => a + r.costMxn, 0);
  const totalTokens = totalInput + totalOutput;

  const monthByStaff = new Map<string, number>();
  for (const row of input.monthStaffRows) {
    if (row.staffId) monthByStaff.set(row.staffId, (monthByStaff.get(row.staffId) ?? 0) + sumTokens(row));
  }
  const monthTotal = input.monthStaffRows.reduce((a, r) => a + sumTokens(r), 0);
  const limitByStaff = new Map<string | null, UsageLimit>(input.limits.map((l) => [l.staffId, l]));

  const people: ConsumoPersonRow[] = input.staffRows
    .filter((row): row is UsageRow & { staffId: string } => row.staffId !== null && sumTokens(row) > 0)
    .map((row) => {
      const label = staffById.get(row.staffId);
      const personal = limitByStaff.get(row.staffId) ?? null;
      return {
        staffId: row.staffId,
        name: label?.name ?? "Persona eliminada",
        puesto: label?.puesto ?? null,
        inputTokens: row.inputTokens,
        outputTokens: row.outputTokens,
        costMxn: row.costMxn,
        pctOfTotal: pct(sumTokens(row), totalTokens),
        personalLimitTokens: personal?.monthlyTokens ?? null,
        personalUsedPct: personal ? pct(monthByStaff.get(row.staffId) ?? 0, personal.monthlyTokens) : null,
        ownVisibility: ownUsageVisible(
          { role: label?.role ?? null },
          input.policy,
          input.overrides.get(row.staffId) ?? "hereda",
        ),
      };
    })
    .sort((a, b) => sumTokens(b) - sumTokens(a) || a.name.localeCompare(b.name, "es-MX"));

  const workspace = limitByStaff.get(null) ?? null;
  const limit: ConsumoLimitState = {
    month: input.month,
    usedTokens: monthTotal,
    limitTokens: workspace?.monthlyTokens ?? null,
    usedPct: workspace ? pct(monthTotal, workspace.monthlyTokens) : null,
    stopOnLimit: workspace?.stopOnLimit ?? false,
  };

  const alerts: ConsumoAlertState[] = [];
  for (const l of input.limits) {
    const used = l.staffId === null ? monthTotal : (monthByStaff.get(l.staffId) ?? 0);
    const usedPct = pct(used, l.monthlyTokens);
    const reached = [...l.alertAt].sort((a, b) => b - a).find((t) => usedPct >= t);
    if (reached === undefined) continue;
    alerts.push({
      staffId: l.staffId,
      name: l.staffId === null ? "Despacho" : (staffById.get(l.staffId)?.name ?? "Persona eliminada"),
      thresholdPct: reached,
      usedPct,
    });
  }
  alerts.sort((a, b) => b.usedPct - a.usedPct);

  return {
    filters: input.filters,
    totals: { inputTokens: totalInput, outputTokens: totalOutput, costMxn: totalCost, activePeople: people.length },
    days,
    features: buildFeatureRows(input.featureRows),
    people,
    limit,
    alerts,
    options: {
      people: input.optionStaffIds
        .map((id) => ({ id, name: staffById.get(id)?.name ?? "Persona eliminada" }))
        .sort((a, b) => a.name.localeCompare(b.name, "es-MX")),
      models: [...new Set(input.optionModels)].sort(),
    },
  };
}

// ── Formatting ──────────────────────────────────────────────────────────────

const TOKENS = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 });
const COMPACT = new Intl.NumberFormat("es-MX", { notation: "compact", maximumFractionDigits: 1 });
const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 });

export const formatTokens = (n: number): string => TOKENS.format(n);
export const formatTokensCompact = (n: number): string => COMPACT.format(n);
export const formatCostMxn = (n: number): string => MXN.format(n);
export const formatPct = (n: number): string => `${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(n)} %`;
