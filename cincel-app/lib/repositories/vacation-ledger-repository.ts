/**
 * Repository of the Vacaciones tables added by #1192: `absence_types`,
 * `holidays` and `vacation_ledger`. Authorization is checked by the actions.
 * Existing request reads and writes stay in `vacations-repository.ts`.
 *
 * Stubs (#1192 owns the bodies): reads return safe empty defaults, writes
 * return `{ ok: false, error: "NOT_IMPLEMENTED" }`.
 */
import { notImplementedResult, stubDefault, type NotImplementedResult } from "@/lib/stubs";
import type { AbsenceType, Holiday, VacationLedgerEntry } from "@/lib/types/vacations-v2";

// ── Absence types ───────────────────────────────────────────────────────────

/** Every type, active or not, in `sortOrder`. */
export async function listAbsenceTypes(options: { activeOnly?: boolean } = {}): Promise<AbsenceType[]> {
  return stubDefault([], options);
}

export async function getAbsenceType(id: string): Promise<AbsenceType | null> {
  return stubDefault(null, id);
}

export async function createAbsenceType(input: Omit<AbsenceType, "id" | "legacyKind">): Promise<NotImplementedResult> {
  return notImplementedResult(input);
}

export async function updateAbsenceType(id: string, patch: Partial<Omit<AbsenceType, "id" | "key" | "legacyKind">>): Promise<NotImplementedResult> {
  return notImplementedResult(id, patch);
}

// ── Holidays ────────────────────────────────────────────────────────────────

/** Holidays whose date falls in `[from, to]`, oldest first. */
export async function listHolidays(range: { from: string; to: string }): Promise<Holiday[]> {
  return stubDefault([], range);
}

export async function upsertHolidays(rows: Array<Omit<Holiday, "id">>): Promise<NotImplementedResult> {
  return notImplementedResult(rows);
}

export async function deleteHoliday(id: string): Promise<NotImplementedResult> {
  return notImplementedResult(id);
}

// ── Ledger ──────────────────────────────────────────────────────────────────

/** The ledger rows of a person, oldest first. */
export async function listLedgerEntries(staffId: string): Promise<VacationLedgerEntry[]> {
  return stubDefault([], staffId);
}

/** The sum of a person's ledger at `asOf` (rows effective by then, expired ones excluded). */
export async function sumLedgerDays(staffId: string, asOf: string): Promise<number> {
  return stubDefault(0, staffId, asOf);
}

/** Appends rows; `source_key` makes the daily cron idempotent. */
export async function appendLedgerEntries(
  rows: Array<Pick<VacationLedgerEntry, "staffId" | "kind" | "days" | "effectiveOn" | "expiresOn" | "requestId" | "reason" | "createdBy" | "sourceKey">>,
): Promise<NotImplementedResult> {
  return notImplementedResult(rows);
}
