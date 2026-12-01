/**
 * Pure helpers of Ajustes › Facturación (#1188): MXN and short-date copy, the
 * period math and the projection. Client-safe.
 */
import type { MeteringPeriod } from "@/lib/metering/types";

const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"] as const;

/** "$1,234.50" in MXN. */
export function formatMxn(amount: number): string {
  return MXN.format(amount);
}

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split("-").map(Number);
  return [y ?? 1970, m ?? 1, d ?? 1];
}

/** "1 nov" for an ISO date (`YYYY-MM-DD`). */
export function formatShortDate(date: string): string {
  const [, m, d] = parts(date);
  return `${d} ${MONTHS[m - 1] ?? ""}`;
}

/** "nov 2026" for an ISO date. */
export function formatMonthYear(date: string): string {
  const [y, m] = parts(date);
  return `${MONTHS[m - 1] ?? ""} ${y}`;
}

/** "1 nov – 30 nov" for a period. */
export function formatPeriod(period: MeteringPeriod): string {
  return `${formatShortDate(period.from)} – ${formatShortDate(period.to)}`;
}

function toUtc(date: string): number {
  const [y, m, d] = parts(date);
  return Date.UTC(y, m - 1, d);
}

/** Whole days from `from` to `to` (both ISO dates). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

/** The ISO date the day after `date`. */
export function nextDay(date: string): string {
  const next = new Date(toUtc(date) + 86_400_000);
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

/** The calendar month that contains `today` (an ISO date), as an inclusive period. */
export function monthPeriod(today: string): MeteringPeriod {
  const [y, m] = parts(today);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
}

/**
 * Projection of the period's cost at its close: the cost to date spread over
 * the days elapsed, extrapolated to the whole period. Never lower than the
 * cost to date.
 */
export function projectPeriodCost(costToDate: number, period: MeteringPeriod, today: string): number {
  const total = daysBetween(period.from, period.to) + 1;
  const elapsed = Math.min(total, Math.max(1, daysBetween(period.from, today) + 1));
  if (elapsed >= total) return costToDate;
  return Math.max(costToDate, (costToDate / elapsed) * total);
}

/** "hace 4 min", "hace 2 h", "hace 3 d", or "justo ahora". */
export function formatAgo(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "justo ahora";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  return `hace ${Math.floor(hours / 24)} d`;
}

/** Unit price of a line (amount over quantity), or null without a quantity. */
export function unitPrice(amountMxn: number, quantity: number | null): number | null {
  return quantity && quantity > 0 ? amountMxn / quantity : null;
}

/** One cost per day from `from` to `to` (inclusive), zero where the service reported nothing. */
export function fillDailyCosts(
  rows: ReadonlyArray<{ day: string | null; costMxn: number }>,
  from: string,
  to: string,
): Array<{ day: string; costMxn: number }> {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    if (row.day) byDay.set(row.day, (byDay.get(row.day) ?? 0) + row.costMxn);
  }
  const out: Array<{ day: string; costMxn: number }> = [];
  for (let day = from, guard = 0; day <= to && guard < 400; day = nextDay(day), guard += 1) {
    out.push({ day, costMxn: byDay.get(day) ?? 0 });
  }
  return out;
}
