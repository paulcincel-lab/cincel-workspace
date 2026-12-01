/**
 * Statutory holidays of the Ley Federal del Trabajo (art. 74) and the import
 * of company holidays (#1192). Pure and client-safe.
 */
import type { Holiday } from "@/lib/types/vacations-v2";

export type HolidayDraft = Omit<Holiday, "id">;

const pad = (n: number): string => String(n).padStart(2, "0");
const iso = (year: number, month: number, day: number): string => `${year}-${pad(month)}-${pad(day)}`;

/** Day of the month of the `n`th `weekday` (0 = domingo … 6 = sábado) of `month` (1-12). */
export function nthWeekdayOfMonth(year: number, month: number, weekday: number, n: number): number {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * The LFT holidays of `year`: 1 Jan, primer lunes de febrero, tercer lunes de
 * marzo, 1 May, 16 Sep, tercer lunes de noviembre, 25 Dec, and 1 Oct every six
 * years from 1994 (transmisión del Poder Ejecutivo Federal).
 */
export function lftHolidays(year: number): HolidayDraft[] {
  const rows: Array<[string, string]> = [
    [iso(year, 1, 1), "Año Nuevo"],
    [iso(year, 2, nthWeekdayOfMonth(year, 2, 1, 1)), "Día de la Constitución (primer lunes de febrero)"],
    [iso(year, 3, nthWeekdayOfMonth(year, 3, 1, 3)), "Natalicio de Benito Juárez (tercer lunes de marzo)"],
    [iso(year, 5, 1), "Día del Trabajo"],
    [iso(year, 9, 16), "Día de la Independencia"],
    [iso(year, 11, nthWeekdayOfMonth(year, 11, 1, 3)), "Día de la Revolución (tercer lunes de noviembre)"],
    [iso(year, 12, 25), "Navidad"],
  ];
  if (year >= 1994 && (year - 1994) % 6 === 0) rows.push([iso(year, 10, 1), "Transmisión del Poder Ejecutivo Federal"]);
  return rows
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, name]) => ({ date, name, kind: "ley" as const, halfDay: false }));
}

export type HolidayImport = {
  rows: HolidayDraft[];
  /** One Spanish message per rejected line, with its line number. */
  errors: string[];
};

const HALF_WORDS = new Set(["medio", "medio dia", "medio día", "si", "sí", "true", "1", "x"]);

/**
 * Parses pasted or uploaded CSV text for the company holidays: one per line,
 * `fecha,nombre[,medio día]`. The date is YYYY-MM-DD or DD/MM/YYYY; a header
 * line and blank lines are skipped; `;` and tab also separate the columns.
 */
export function parseHolidayImport(text: string): HolidayImport {
  const rows: HolidayDraft[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim();
    if (!line) return;
    const cells = line.split(/[,;\t]/).map((cell) => cell.trim().replace(/^"|"$/g, ""));
    const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cells[0] ?? "");
    const date = slash ? iso(Number(slash[3]), Number(slash[2]), Number(slash[1])) : (cells[0] ?? "");
    if (index === 0 && !isIsoDate(date) && /fecha|date/i.test(cells[0] ?? "")) return;
    if (!isIsoDate(date)) {
      errors.push(`Línea ${index + 1}: la fecha debe ser AAAA-MM-DD o DD/MM/AAAA.`);
      return;
    }
    const name = cells[1] ?? "";
    if (!name) {
      errors.push(`Línea ${index + 1}: falta el nombre.`);
      return;
    }
    if (seen.has(date)) {
      errors.push(`Línea ${index + 1}: la fecha ${date} está repetida.`);
      return;
    }
    seen.add(date);
    rows.push({ date, name: name.slice(0, 120), kind: "empresa", halfDay: HALF_WORDS.has((cells[2] ?? "").toLowerCase()) });
  });
  return { rows, errors };
}
