/** Page data of Ajustes › Vacaciones (#1192). Plain types, client-safe. */
import type { AbsenceType, Holiday, LedgerBalance, VacationPolicy } from "@/lib/types/vacations-v2";

/** One row of "Saldos": the ledger balance of a person and the per-person override that stays. */
export type VacationBalanceRow = {
  staffId: string;
  name: string;
  /** `staff_profiles.vacation_days`; null = the policy decides. */
  overrideDays: number | null;
  balance: LedgerBalance;
};

export type AjustesVacacionesPageData = {
  policy: VacationPolicy;
  absenceTypes: AbsenceType[];
  /** The year `holidays` covers. */
  holidaysYear: number;
  holidays: Holiday[];
  balances: VacationBalanceRow[];
};

/** Result of adding or importing holidays. */
export type HolidaysSaved = { holidays: Holiday[]; added: number; updated: number };
