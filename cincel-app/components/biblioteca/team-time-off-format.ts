/**
 * Pure copy helpers of Tiempo libre del equipo (#1192): the sentence of a
 * conflict, the duration of a request and the coverage line. Spanish, sentence
 * case, es-MX dates in lowercase. Client-safe.
 */
import { daysLabel, formatDay, formatRange } from "@/components/biblioteca/vacation-format";
import type { TimeOffConflict, CoverageRow, TimeOffQueueItem } from "@/lib/vacations/team-time-off";

/** "Con Ana y Luis de Construcción: hasta 3 de 5 fuera" or "Entrega de Casa Roble el 22 dic". */
export function conflictText(conflict: TimeOffConflict): string {
  if (conflict.kind === "entrega") {
    return `Entrega de ${conflict.projectName} el ${formatDay(conflict.date)}`;
  }
  const names = conflict.names;
  const who = names.length <= 2 ? names.join(" y ") : `${names.slice(0, 2).join(", ")} y ${names.length - 2} más`;
  const base = `${who} de ${conflict.area} también ${names.length === 1 ? "está fuera" : "están fuera"}: hasta ${conflict.peakOut} de ${conflict.total} fuera`;
  return conflict.overLimit ? `${base}, más de lo permitido` : base;
}

/** "Medio día (mañana)", "Por horas, 09:00–13:00" or "" for a full-day request. */
export function durationText(item: Pick<TimeOffQueueItem, "duration" | "half" | "fromTime" | "toTime">): string {
  if (item.duration === "medio_dia") return item.half === "pm" ? "Medio día (tarde)" : "Medio día (mañana)";
  if (item.duration === "horas") return item.fromTime && item.toTime ? `Por horas, ${item.fromTime}–${item.toTime}` : "Por horas";
  return "";
}

/** "5 días · 16 – 20 dic". */
export function requestSummary(item: Pick<TimeOffQueueItem, "from" | "to" | "days">): string {
  return `${daysLabel(item.days)} · ${formatRange(item.from, item.to)}`;
}

/** "Construcción: 2 de 5 fuera el 22 dic". */
export function coverageText(row: CoverageRow): string {
  return `${row.area}: ${row.out} de ${row.total} fuera el ${formatDay(row.date)}`;
}

/** "Te quedarán 9 días" style line for the approver: "Le quedarían 9 días". */
export function balanceAfterText(balanceAfter: number): string {
  const rounded = Math.round(balanceAfter * 100) / 100;
  return rounded < 0 ? `Quedaría ${daysLabel(Math.abs(rounded))} abajo de su saldo` : `Le quedarían ${daysLabel(rounded)}`;
}
