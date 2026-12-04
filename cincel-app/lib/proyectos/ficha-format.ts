const DATE = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const SURFACE = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });

/** "2 dic 2026" from an ISO date (`YYYY-MM-DD`) or timestamp; "—" when absent or invalid. */
export function formatFichaDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? "—" : DATE.format(d).replace(/\./g, "");
}

/** "420 m²" (es-MX grouping, no useless decimals) from a number or a decimal string; "—" when absent or not positive. */
export function formatSurface(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? `${SURFACE.format(n)} m²` : "—";
}
