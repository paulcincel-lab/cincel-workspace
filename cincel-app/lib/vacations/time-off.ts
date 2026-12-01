/**
 * "Mi tiempo libre" (#1192): the shape the employee screen reads and the pure
 * helpers behind it (labels, the impact line, the year strip). Plain module,
 * client-safe; the database read is in `time-off-reads.ts`.
 */
import type { VacationStatus } from "@/lib/types/redesign";
import type {
  AbsenceType,
  Holiday,
  LedgerBalance,
  VacationDuration,
  VacationHalf,
  VacationPolicy,
} from "@/lib/types/vacations-v2";
import { addDays } from "@/lib/vacations/balance";
import { absenceDates } from "@/lib/vacations/working-days";

/** One of the viewer's requests of the year, with what the old request shape does not carry. */
export type TimeOffRequest = {
  id: string;
  from: string;
  to: string;
  absenceTypeId: string | null;
  typeName: string;
  days: number;
  duration: VacationDuration;
  half: VacationHalf | null;
  /** "HH:MM". */
  fromTime: string | null;
  toTime: string | null;
  status: VacationStatus;
  comment: string;
  decisionNote: string | null;
  attachmentName: string | null;
  hasAttachment: boolean;
};

export type TimeOffApproval = {
  approver: VacationPolicy["approval"]["approver"];
  secondLevelAboveDays: number | null;
  minNoticeDays: number;
};

/** Everything the "Mi tiempo libre" screen shows for the signed-in person. */
export type MyTimeOff = {
  staffId: string;
  /** "YYYY-MM-DD" in the organization's time zone. */
  today: string;
  year: number;
  balance: LedgerBalance;
  /** "Permisos con goce": hours taken this year, in `hoursPerDay`-hour days. */
  permisos: { hoursTaken: number; hoursPerDay: number };
  /** Active types, in the admin's order. */
  types: AbsenceType[];
  /** Holidays of `year` and the next one (a request can cross the new year). */
  holidays: Holiday[];
  workDays: number[];
  hoursPerDay: number;
  approval: TimeOffApproval;
  /** Requests of the year, newest first. */
  requests: TimeOffRequest[];
};

const NUMBER = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });

/** "1 día", "medio día", "2.5 días". */
export function formatDays(days: number): string {
  if (days === 1) return "1 día";
  if (days === 0.5) return "medio día";
  return `${NUMBER.format(days)} días`;
}

/** "12 h", "1.5 h". */
export function formatHours(hours: number): string {
  return `${NUMBER.format(hours)} h`;
}

/** "3 años de antigüedad · 16 días por año". */
export function seniorityLine(balance: Pick<LedgerBalance, "seniorityYears" | "daysPerYear">): string {
  const years = balance.seniorityYears;
  const seniority = years === 1 ? "1 año de antigüedad" : `${years} años de antigüedad`;
  return `${seniority} · ${NUMBER.format(balance.daysPerYear)} días por año`;
}

/** Who decides, as the request form says it. */
export function approverText(approval: TimeOffApproval): string {
  const who =
    approval.approver === "lider_directo"
      ? "Tu líder directo"
      : approval.approver === "direccion"
        ? "Dirección"
        : "Quien tenga el permiso de aprobar";
  const second =
    approval.secondLevelAboveDays !== null
      ? `; arriba de ${formatDays(approval.secondLevelAboveDays)} pasa a una segunda revisión`
      : "";
  return `${who}${second}.`;
}

/** The line under the live count: "Te quedarán 9 días" or why there is no balance impact. */
export function impactLine(input: { type: AbsenceType | null; available: number; days: number }): string | null {
  const { type, available, days } = input;
  if (!type || days <= 0) return null;
  if (!type.deductsVacation) return "No se descuenta de tus vacaciones.";
  const remaining = Math.round((available - days) * 100) / 100;
  if (remaining >= 0) return `Te quedarán ${formatDays(remaining)}`;
  return `Pasas tu saldo por ${formatDays(-remaining)}. Puedes enviarla; quien la apruebe decide.`;
}

/** "08:00 – 12:00" for an hours request, "mañana"/"tarde" for a half day, "" for whole days. */
export function durationLabel(request: Pick<TimeOffRequest, "duration" | "half" | "fromTime" | "toTime">): string {
  if (request.duration === "medio_dia") return request.half === "pm" ? "Medio día · tarde" : "Medio día · mañana";
  if (request.duration === "horas" && request.fromTime && request.toTime) return `${request.fromTime} – ${request.toTime}`;
  return "Día completo";
}

/** Cancel is offered for an open request, or an approved one that has not started. */
export function canCancelTimeOff(request: Pick<TimeOffRequest, "status" | "from">, today: string): boolean {
  if (request.status === "pendiente" || request.status === "en_segunda_revision") return true;
  return request.status === "aprobada" && request.from > today;
}

export type StripCellKind = "libre" | "descanso" | "festivo" | "aprobado" | "pendiente";
export type StripCell = { date: string; day: number; kind: StripCellKind; label: string | null };
export type StripMonth = { month: string; cells: StripCell[] };

/**
 * The year strip: one row of days per month, marking approved days, open
 * requests, holidays and weekends (days outside `workDays`). Approved wins
 * over a holiday on the same day only when the day really counts as absence.
 */
export function yearStrip(input: {
  year: number;
  requests: Pick<TimeOffRequest, "from" | "to" | "duration" | "status" | "typeName">[];
  holidays: Pick<Holiday, "date" | "name" | "halfDay">[];
  workDays: number[];
}): StripMonth[] {
  const { year, requests, holidays, workDays } = input;
  const approved = new Map<string, string>();
  const pending = new Map<string, string>();
  for (const request of requests) {
    const target =
      request.status === "aprobada" ? approved : request.status === "pendiente" || request.status === "en_segunda_revision" ? pending : null;
    if (!target) continue;
    for (const date of absenceDates(request, workDays, holidays)) target.set(date, request.typeName);
  }
  const holidayByDate = new Map(holidays.map((h) => [h.date, h.name]));
  const months: StripMonth[] = [];
  for (let m = 1; m <= 12; m++) {
    const month = `${year}-${String(m).padStart(2, "0")}`;
    const first = `${month}-01`;
    const total = new Date(Date.UTC(year, m, 0)).getUTCDate();
    const cells: StripCell[] = [];
    for (let d = 0; d < total; d++) {
      const date = addDays(first, d);
      const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
      let kind: StripCellKind = "libre";
      let label: string | null = null;
      if (approved.has(date)) {
        kind = "aprobado";
        label = approved.get(date) ?? null;
      } else if (pending.has(date)) {
        kind = "pendiente";
        label = pending.get(date) ?? null;
      } else if (holidayByDate.has(date)) {
        kind = "festivo";
        label = holidayByDate.get(date) ?? null;
      } else if (!workDays.includes(weekday)) {
        kind = "descanso";
      }
      cells.push({ date, day: d + 1, kind, label });
    }
    months.push({ month, cells });
  }
  return months;
}
