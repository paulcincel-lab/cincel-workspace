import {
  PROSPECT_STAGES,
  type ProspectKpis,
  type ProspectRow,
  type ProspectStage,
  type ProspectosFilters,
  type ProspectosPageData,
} from "@/lib/types/proyectos-v2";

/**
 * Pure helpers of the Prospectos section (#1211): the cache patches behind
 * the optimistic add, edit, delete and undo, the KPIs they keep in step, the
 * client-side filters and the number and date copy. No React, no I/O.
 */

/** The one filter key the section loads under; the stage tile and the search filter the loaded rows on the client. */
export const PROSPECTOS_LOAD_FILTERS: ProspectosFilters = { q: "", stage: null };

/** Prefix of every cached `qk.proyectos.prospectos(f)`. */
export const PROSPECTOS_KEY_PREFIX = ["proyectos", "prospectos"] as const;

/** How long the "Prospecto borrado" toast offers Deshacer (plan P4). */
export const PROSPECT_UNDO_MS = 6000;

/** Chart slot per stage, for the Estado badge (`AreaBadge`): chart-1, chart-3 and chart-4. */
export const PROSPECT_STAGE_SLOT: Record<ProspectStage, number> = {
  en_revision: 1,
  propuesta_enviada: 3,
  seguimiento: 4,
};

/** Id prefix of a row that only exists on the client until its create settles. */
export const TEMP_PROSPECT_PREFIX = "tmp-";

export function isTempProspect(id: string): boolean {
  return id.startsWith(TEMP_PROSPECT_PREFIX);
}

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const MXN_COMPACT = new Intl.NumberFormat("es-MX", { notation: "compact", maximumFractionDigits: 1 });

/** "$ 1,200,000" style amount in MXN, or "—" without a value. */
export function formatProspectValue(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : MXN.format(value);
}

/** Short amount for the Trend card: "$ 12.4 M" (es-MX compact), "$ 0" at zero. */
export function formatPotentialValue(value: number): string {
  return value === 0 ? "$ 0" : `$ ${MXN_COMPACT.format(value)}`;
}

/**
 * The quick-add and sheet value field: digits with optional commas, spaces,
 * "$" and a decimal part. Empty is `null` (no value); anything else that is
 * not a non-negative number is `undefined` (invalid).
 */
export function parseValueInput(text: string): number | null | undefined {
  const cleaned = text.replace(/[\s$,]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  const n = Number(cleaned);
  return Number.isFinite(n) && n <= 999_999_999_999 ? n : undefined;
}

const SHORT_DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

/** "12 dic" from an ISO date (`YYYY-MM-DD`) or timestamp; "—" when absent. */
export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? "—" : SHORT_DATE.format(d).replace(".", "");
}

/** Initials of a name, at most two letters. */
export function nameInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** KPIs recomputed from the rows (the optimistic patches keep the counts and the potential value in step). */
export function computeKpis(rows: readonly ProspectRow[], today: string, weeklyValueMxn: number[] = []): ProspectKpis {
  const byStage: Record<ProspectStage, number> = { en_revision: 0, propuesta_enviada: 0, seguimiento: 0 };
  let value = 0;
  let due = 0;
  for (const row of rows) {
    byStage[row.stage] += 1;
    value += row.estimatedValueMxn ?? 0;
    if (row.nextStepOn && row.nextStepOn <= today) due += 1;
  }
  return { count: rows.length, potentialValueMxn: value, byStage, followUpsDue: due, weeklyValueMxn: withLastPoint(weeklyValueMxn, value) };
}

/** The sparkline series with its last point set to today's value (the series itself comes from the server). */
function withLastPoint(series: number[], value: number): number[] {
  if (series.length === 0) return series;
  return [...series.slice(0, -1), value];
}

function withRows(data: ProspectosPageData, rows: ProspectRow[], today: string): ProspectosPageData {
  return { rows, kpis: computeKpis(rows, today, data.kpis.weeklyValueMxn) };
}

/** A new row at the top (the optimistic add). */
export function addProspect(data: ProspectosPageData, row: ProspectRow, today: string): ProspectosPageData {
  return withRows(data, [row, ...data.rows.filter((r) => r.id !== row.id)], today);
}

/** The row `id` replaced by `row` in place (the temp row becoming the real one). */
export function replaceProspect(data: ProspectosPageData, id: string, row: ProspectRow, today: string): ProspectosPageData {
  if (!data.rows.some((r) => r.id === id)) return data;
  return withRows(
    data,
    data.rows.map((r) => (r.id === id ? row : r)),
    today,
  );
}

/** `patch` merged into the row `id`. */
export function patchProspect(
  data: ProspectosPageData,
  id: string,
  patch: Partial<ProspectRow>,
  today: string,
): ProspectosPageData {
  if (!data.rows.some((r) => r.id === id)) return data;
  return withRows(
    data,
    data.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    today,
  );
}

/** The row `id` removed (the optimistic delete and promote). */
export function removeProspect(data: ProspectosPageData, id: string, today: string): ProspectosPageData {
  if (!data.rows.some((r) => r.id === id)) return data;
  return withRows(
    data,
    data.rows.filter((r) => r.id !== id),
    today,
  );
}

/** The row put back at `index` (clamped), as it was before the delete: the undo. */
export function restoreProspect(
  data: ProspectosPageData,
  row: ProspectRow,
  index: number,
  today: string,
): ProspectosPageData {
  if (data.rows.some((r) => r.id === row.id)) return data;
  const rows = [...data.rows];
  rows.splice(Math.max(0, Math.min(index, rows.length)), 0, row);
  return withRows(data, rows, today);
}

/** Rows matching the stage tile and the search text (name, client, responsable). */
export function filterProspects(rows: readonly ProspectRow[], stage: ProspectStage | null, q: string): ProspectRow[] {
  const needle = q.trim().toLowerCase();
  return rows.filter((r) => {
    if (stage && r.stage !== stage) return false;
    if (!needle) return true;
    return [r.name, r.clientName, r.managerName].some((t) => t?.toLowerCase().includes(needle));
  });
}

/** Rows per stage, in stage order, for the Visual grouping. */
export function groupByStage(rows: readonly ProspectRow[]): Array<{ stage: ProspectStage; rows: ProspectRow[] }> {
  return PROSPECT_STAGES.map((stage) => ({ stage, rows: rows.filter((r) => r.stage === stage) }));
}

/** A client-side row for the optimistic add; its id is replaced by the real one when the create settles. */
export function tempProspectRow(input: {
  tempId: string;
  name: string;
  clientId: string | null;
  clientName: string | null;
  estimatedValueMxn: number | null;
  managerId: string | null;
  managerName: string | null;
  now: string;
}): ProspectRow {
  return {
    id: input.tempId,
    name: input.name,
    stage: "en_revision",
    estimatedValueMxn: input.estimatedValueMxn,
    nextStepOn: null,
    nextStepNote: null,
    projectKind: null,
    scope: null,
    clientId: input.clientId,
    clientName: input.clientName,
    coverUrl: null,
    managerId: input.managerId,
    managerName: input.managerName,
    lastActivityAt: input.now,
    lastActivityText: "Prospecto registrado",
    createdAt: input.now,
    updatedAt: input.now,
  };
}

/** The server patch of an inline edit mapped onto the row fields. */
export type ProspectPatch = Partial<
  Pick<
    ProspectRow,
    "name" | "stage" | "estimatedValueMxn" | "nextStepOn" | "nextStepNote" | "projectKind" | "scope" | "clientId" | "managerId"
  >
>;
