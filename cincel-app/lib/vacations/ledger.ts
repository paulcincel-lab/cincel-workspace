/**
 * The vacation ledger functions (#1192): the balance is the sum of the
 * ledger, grants come on each anniversary and carry-over expires. Pure and
 * client-safe; the database access is in `vacation-ledger-repository.ts`.
 *
 * How the ledger works:
 * - `otorgado` (+): the days of the new period, on each work anniversary (or
 *   on 1 January with the calendar-year period).
 * - `arrastre` (+) and `vence` (-): when a period closes, the days left are
 *   removed with one `vence` row and the part allowed to carry over comes
 *   back as one `arrastre` row that expires after `expireAfterMonths`; when
 *   that day comes, what was not used is removed with another `vence` row.
 *   Carry-over is spent first.
 * - `tomado` (-): days of an approved request, effective on its first day.
 *   Those still ahead already come off the available days.
 * - `ajuste` (+/-): a manual adjustment, always with a reason.
 */
import type { LedgerBalance, VacationLedgerEntry, VacationPolicy } from "@/lib/types/vacations-v2";

type NewLedgerEntry = Pick<VacationLedgerEntry, "staffId" | "kind" | "days" | "effectiveOn" | "expiresOn" | "sourceKey">;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function parts(date: string): { y: number; m: number; d: number } {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number) as [number, number, number];
  return { y, m, d };
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

/** The last day of `month` (1-12) of `year`. */
function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** `startDate` moved `years` ahead; 29 February lands on 28 February in a year that has no 29th. */
export function anniversaryDate(startDate: string, years: number): string {
  const { y, m, d } = parts(startDate);
  const year = y + years;
  return `${pad(year, 4)}-${pad(m)}-${pad(Math.min(d, lastDayOfMonth(year, m)))}`;
}

/** `date` plus `months` months, clamped to the end of a shorter month. */
export function addMonthsToDate(date: string, months: number): string {
  const { y, m, d } = parts(date);
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(d, lastDayOfMonth(year, month)))}`;
}

/** Vacation days per year for a number of full years of seniority under `policy` (extra days included). 0 before the first year. */
export function daysForSeniority(years: number, policy: VacationPolicy): number {
  if (!Number.isFinite(years) || years < 1) return 0;
  const full = Math.floor(years);
  const rows = [...policy.seniorityTable].sort((a, b) => a.fromYear - b.fromYear);
  let row = rows.find((r) => full >= r.fromYear && (r.toYear === null || full <= r.toYear));
  // A gap in the table keeps the row just below; past the last row keeps the last one.
  if (!row) row = [...rows].reverse().find((r) => r.fromYear <= full);
  if (!row) return 0;
  return round2(row.days + policy.extraDays);
}

/** Full years of seniority at `today` for someone who started on `startDate` (ISO dates). */
export function seniorityYears(startDate: string, today: string): number {
  if (!startDate || today < startDate) return 0;
  let years = parts(today).y - parts(startDate).y;
  while (years > 0 && anniversaryDate(startDate, years) > today) years--;
  return Math.max(0, years);
}

/** The first day of the period `today` is in: the latest anniversary (or the start date), or 1 January. */
export function periodStart(input: { policy: VacationPolicy; startDate: string | null; today: string }): string {
  const { policy, startDate, today } = input;
  if (policy.period === "anio_calendario" || !startDate || startDate > today) return `${pad(parts(today).y, 4)}-01-01`;
  const years = seniorityYears(startDate, today);
  return years < 1 ? startDate : anniversaryDate(startDate, years);
}

/** The day the grant that is due as of `today` is effective on, with the seniority it uses; null when none. */
function dueGrant(policy: VacationPolicy, startDate: string | null, today: string): { on: string; years: number } | null {
  if (!startDate || startDate > today) return null;
  if (policy.period === "anio_calendario") {
    const on = `${pad(parts(today).y, 4)}-01-01`;
    const years = seniorityYears(startDate, on);
    return years >= 1 ? { on, years } : null;
  }
  const years = seniorityYears(startDate, today);
  return years >= 1 ? { on: anniversaryDate(startDate, years), years } : null;
}

/** Days the person has by `asOf`: every row effective by then, plus `tomado` rows still ahead (already committed). */
function balanceAt(entries: VacationLedgerEntry[] | NewLedgerEntry[], asOf: string): number {
  let sum = 0;
  for (const e of entries) {
    if (e.effectiveOn <= asOf || e.kind === "tomado") sum += e.days;
  }
  return round2(sum);
}

/** The balance of `entries` at `today`, with the carry-over about to expire. `pendingDays` are requests not decided yet. */
export function ledgerBalance(input: {
  entries: VacationLedgerEntry[];
  policy: VacationPolicy;
  startDate: string | null;
  today: string;
  pendingDays?: number;
}): LedgerBalance {
  const { entries, policy, startDate, today } = input;
  const pending = round2(Math.max(0, input.pendingDays ?? 0));
  const years = startDate ? seniorityYears(startDate, today) : 0;
  const start = periodStart({ policy, startDate, today });

  let taken = 0;
  for (const e of entries) {
    if (e.kind === "tomado" && e.effectiveOn >= start && e.effectiveOn <= today) taken += -e.days;
  }

  // Carry-over still open: what was carried less what was used since (carry-over is spent first).
  let expiringDays = 0;
  let expiringOn: string | null = null;
  for (const e of entries) {
    if (e.kind !== "arrastre" || !e.expiresOn || e.expiresOn <= today || e.effectiveOn > today) continue;
    const used = entries
      .filter((t) => t.kind === "tomado" && t.effectiveOn >= e.effectiveOn && t.effectiveOn <= today)
      .reduce((sum, t) => sum - t.days, 0);
    const left = Math.max(0, e.days - used);
    if (left <= 0) continue;
    expiringDays += left;
    if (expiringOn === null || e.expiresOn < expiringOn) expiringOn = e.expiresOn;
  }
  const available = round2(balanceAt(entries, today) - pending);
  const expiring = expiringOn ? { days: round2(Math.min(expiringDays, Math.max(0, available))), on: expiringOn } : null;

  return {
    seniorityYears: years,
    daysPerYear: daysForSeniority(years, policy),
    available,
    taken: round2(taken),
    pending,
    expiring: expiring && expiring.days > 0 ? expiring : null,
  };
}

/** The ledger rows the daily cron would add today: `otorgado` on an anniversary and `vence` for expired carry-over. */
export function dueLedgerEntries(input: {
  entries: VacationLedgerEntry[];
  policy: VacationPolicy;
  staff: { staffId: string; startDate: string | null };
  today: string;
}): NewLedgerEntry[] {
  const { entries, policy, today } = input;
  const { staffId, startDate } = input.staff;
  const known = new Set(entries.map((e) => e.sourceKey).filter((k): k is string => !!k));
  const out: NewLedgerEntry[] = [];
  const all: NewLedgerEntry[] = [...entries];
  const push = (row: NewLedgerEntry) => {
    if (row.sourceKey) known.add(row.sourceKey);
    out.push(row);
    all.push(row);
  };

  // 1. The grant of the period that started, closing the one before.
  const grant = dueGrant(policy, startDate, today);
  // Anniversaries up to the opening balance are already inside it: only later ones accrue.
  const opening = openingEffectiveOn(entries, staffId);
  if (grant && opening !== null && grant.on <= opening) {
    // nothing to grant for this period
  } else if (grant && !known.has(`otorgado:${staffId}:${grant.on}`)) {
    // Days left when the period closes; negative balances are not carried.
    const left = Math.max(0, round2(entries.filter((e) => e.effectiveOn < grant.on).reduce((sum, e) => sum + e.days, 0)));
    if (left > 0) {
      push({ staffId, kind: "vence", days: -left, effectiveOn: grant.on, expiresOn: null, sourceKey: `vence:${staffId}:${grant.on}` });
      const carry = round2(Math.min(left, policy.carryOver.maxDays));
      if (carry > 0) {
        const months = policy.carryOver.expireAfterMonths;
        push({
          staffId,
          kind: "arrastre",
          days: carry,
          effectiveOn: grant.on,
          expiresOn: months > 0 ? addMonthsToDate(grant.on, months) : null,
          sourceKey: `arrastre:${staffId}:${grant.on}`,
        });
      }
    }
    const days = daysForSeniority(grant.years, policy);
    if (days > 0) {
      push({ staffId, kind: "otorgado", days, effectiveOn: grant.on, expiresOn: null, sourceKey: `otorgado:${staffId}:${grant.on}` });
    }
  }

  // 2. Carry-over past its expiry: remove what was not used.
  for (const e of entries) {
    if (e.kind !== "arrastre" || !e.expiresOn || e.expiresOn > today) continue;
    const key = `vence:${staffId}:carry:${e.effectiveOn}`;
    if (known.has(key)) continue;
    const used = all
      .filter((t) => t.kind === "tomado" && t.effectiveOn >= e.effectiveOn && t.effectiveOn < (e.expiresOn as string))
      .reduce((sum, t) => sum - t.days, 0);
    const unused = Math.max(0, e.days - used);
    const lose = round2(Math.min(unused, Math.max(0, balanceAt(all, e.expiresOn))));
    if (lose > 0) push({ staffId, kind: "vence", days: -lose, effectiveOn: e.expiresOn, expiresOn: null, sourceKey: key });
  }

  return out;
}

/** Reason of the opening entry written when a hire date is set for the first time. */
export const OPENING_REASON = "Saldo inicial";

/** `source_key` of the opening entry of `staffId` (one per person, so writing it twice adds nothing). */
export function openingSourceKey(staffId: string): string {
  return `saldo-inicial:${staffId}`;
}

/** The day the opening entry of `staffId` is effective on; null when the person has none. */
export function openingEffectiveOn(entries: Array<Pick<VacationLedgerEntry, "sourceKey" | "effectiveOn">>, staffId: string): string | null {
  const key = openingSourceKey(staffId);
  return entries.find((e) => e.sourceKey === key)?.effectiveOn ?? null;
}

/** True when the person's balance is the ledger one: a hire date and an opening entry. Everyone else keeps the old balance. */
export function usesLedgerBalance(input: {
  hireDate: string | null;
  entries: Array<Pick<VacationLedgerEntry, "sourceKey" | "effectiveOn">>;
  staffId: string;
}): boolean {
  return !!input.hireDate && openingEffectiveOn(input.entries, input.staffId) !== null;
}

/** The ledger balance in the shape of the old one, for the screens that show `VacationBalance`. */
export function legacyAsLedgerBalance(input: {
  balance: { entitled: number; taken: number; pending: number; available: number };
}): LedgerBalance {
  const { entitled, taken, pending, available } = input.balance;
  return { seniorityYears: 0, daysPerYear: entitled, available, taken, pending, expiring: null };
}

type OpeningRow = NewLedgerEntry & { reason: string };

/**
 * The opening entry for a person whose hire date was just set: it brings the
 * ledger sum at `today` to `oldAvailable` (the balance they saw, without the
 * days of requests still waiting), so nothing changes for them; the cron then
 * accrues only the anniversaries after `today`. Empty when the person already
 * has one. The table does not accept a 0-day row, so an already equal ledger
 * gets a pair of 0.01 / -0.01 rows that still mark the opening.
 */
export function openingEntries(input: {
  staffId: string;
  entries: VacationLedgerEntry[];
  oldAvailable: number;
  today: string;
}): OpeningRow[] {
  const { staffId, entries, today } = input;
  if (openingEffectiveOn(entries, staffId) !== null) return [];
  const delta = round2(input.oldAvailable - balanceAt(entries, today));
  const base = { staffId, effectiveOn: today, expiresOn: null, reason: OPENING_REASON };
  if (delta !== 0) return [{ ...base, kind: "ajuste", days: delta, sourceKey: openingSourceKey(staffId) }];
  return [
    { ...base, kind: "ajuste", days: 0.01, sourceKey: openingSourceKey(staffId) },
    { ...base, kind: "ajuste", days: -0.01, sourceKey: `${openingSourceKey(staffId)}:cierre` },
  ];
}
