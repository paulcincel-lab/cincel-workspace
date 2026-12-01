/**
 * Vacaciones y tiempo libre contracts (#1192): absence types, durations,
 * the ledger, holidays and the policy. Plain types, client-safe. The old
 * `VacationKind`, `VacationStatus` and `VacationBalance` in `redesign.ts`
 * keep working: this file only adds.
 */

export type VacationDuration = "dia" | "medio_dia" | "horas";
export type VacationHalf = "am" | "pm";
export type VacationLedgerKind = "otorgado" | "tomado" | "ajuste" | "arrastre" | "vence";
export type HolidayKind = "ley" | "empresa";

/** Statuses of a request, now with the second approval level. */
export type VacationRequestStatus = "pendiente" | "en_segunda_revision" | "aprobada" | "rechazada" | "cancelada";

export type AbsenceType = {
  id: string;
  key: string;
  name: string;
  paid: boolean;
  deductsVacation: boolean;
  requiresAttachment: boolean;
  allowsHalfDay: boolean;
  allowsHours: boolean;
  active: boolean;
  sortOrder: number;
  /** The old `vacation_kind` this type stands for; null for types that did not exist before. */
  legacyKind: "vacaciones" | "personal" | "enfermedad" | null;
};

export type Holiday = {
  id: string;
  /** ISO date. */
  date: string;
  name: string;
  kind: HolidayKind;
  /** Company days can be half days (counted as 0.5). */
  halfDay: boolean;
};

export type VacationLedgerEntry = {
  id: string;
  staffId: string;
  kind: VacationLedgerKind;
  /** Signed: grants and carry-over positive, taken and expired negative. */
  days: number;
  effectiveOn: string;
  expiresOn: string | null;
  requestId: string | null;
  reason: string | null;
  createdBy: string | null;
  sourceKey: string | null;
  createdAt: string;
};

/** The ledger-based balance behind the "Mi tiempo libre" cards. Every number can be explained by ledger rows. */
export type LedgerBalance = {
  /** Vacation days with seniority, e.g. "3 años de antigüedad · 16 días por año". */
  seniorityYears: number;
  daysPerYear: number;
  available: number;
  taken: number;
  pending: number;
  /** Carry-over about to expire and when. */
  expiring: { days: number; on: string } | null;
};

/** What a request needs to count its days. */
export type VacationDaysInput = {
  from: string;
  to: string;
  duration: VacationDuration;
  half?: VacationHalf;
  fromTime?: string;
  toTime?: string;
  /** `TimeTrackingSettings.workDays` (0 = domingo … 6 = sábado). */
  workDays: number[];
  /** `TimeTrackingSettings.hoursPerDay`, to convert hours into days. */
  hoursPerDay: number;
  holidays: Pick<Holiday, "date" | "halfDay">[];
};

/** A seniority row of the LFT table: the years it covers and the days per year. */
export type SeniorityRow = { fromYear: number; toYear: number | null; days: number };

/** `app_settings('vacation_policy')`. */
export type VacationPolicy = {
  /** Days by seniority (the 2023 LFT table by default). */
  seniorityTable: SeniorityRow[];
  /** Company extra days on top of the table. */
  extraDays: number;
  /** By work anniversary (the LFT default) or by calendar year. */
  period: "aniversario" | "anio_calendario";
  carryOver: { maxDays: number; expireAfterMonths: number };
  approval: {
    /** Who approves: the direct lead by puesto, Dirección, or anyone with the permission. */
    approver: "lider_directo" | "direccion" | "permiso";
    /** A second level above this many days; null = single level. */
    secondLevelAboveDays: number | null;
    minNoticeDays: number;
    /** The most people from one área out at once; null = no limit. */
    maxAreaOut: number | null;
  };
};

export type AdjustBalanceInput = { staffId: string; days: number; reason: string };
