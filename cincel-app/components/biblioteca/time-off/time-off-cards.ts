/** The "Mi tiempo libre" balance cards as `KpiWidget` items (#1192). Pure and client-safe. */
import { formatDay } from "@/components/biblioteca/vacation-format";
import type { MyTimeOff } from "@/lib/vacations/time-off";
import { formatDays, formatHours, seniorityLine } from "@/lib/vacations/time-off";
import type { KpiDatum } from "@/lib/types/widgets";

/** Vacaciones (seniority and days per year), Disponibles, Tomados, Pendientes de aprobar, Por vencer and Permisos con goce. */
export function timeOffCards(timeOff: Pick<MyTimeOff, "balance" | "permisos">): KpiDatum[] {
  const { balance, permisos } = timeOff;
  return [
    {
      key: "vacaciones",
      label: "Vacaciones",
      value: balance.daysPerYear,
      display: formatDays(balance.daysPerYear),
      caption: seniorityLine(balance),
    },
    { key: "disponibles", label: "Disponibles", value: balance.available, display: formatDays(balance.available), caption: "Ya sin lo pendiente" },
    { key: "tomados", label: "Tomados", value: balance.taken, display: formatDays(balance.taken), caption: "En el periodo actual" },
    {
      key: "pendientes",
      label: "Pendientes de aprobar",
      value: balance.pending,
      display: formatDays(balance.pending),
      caption: "Esperan una decisión",
    },
    {
      key: "por-vencer",
      label: "Por vencer",
      value: balance.expiring?.days ?? 0,
      display: balance.expiring ? formatDays(balance.expiring.days) : "Ninguno",
      caption: balance.expiring ? `Vencen el ${formatDay(balance.expiring.on)}` : "No tienes días de arrastre por vencer",
    },
    {
      key: "permisos",
      label: "Permisos con goce",
      value: permisos.hoursTaken,
      display: formatHours(permisos.hoursTaken),
      caption: "Tomados este año",
    },
  ];
}
