"use client";

import { CalendarRange } from "lucide-react";

import { WidgetCard } from "@/components/widgets/WidgetCard";
import { yearStrip, type MyTimeOff, type StripCell, type StripCellKind } from "@/lib/vacations/time-off";
import { formatMonthName } from "@/components/biblioteca/vacation-format";

export type TimeOffYearStripProps = Pick<MyTimeOff, "year" | "requests" | "holidays" | "workDays">;

const CELL_CLASS: Record<StripCellKind, string> = {
  libre: "border border-border bg-background",
  descanso: "bg-muted",
  festivo: "bg-warning/40",
  aprobado: "bg-primary",
  pendiente: "border border-primary bg-primary/20",
};

const LEGEND: { kind: StripCellKind; label: string }[] = [
  { kind: "aprobado", label: "Aprobado" },
  { kind: "pendiente", label: "Por aprobar" },
  { kind: "festivo", label: "Festivo" },
  { kind: "descanso", label: "Día de descanso" },
];

function summary(cells: StripCell[]): string {
  const count = (kind: StripCellKind) => cells.filter((c) => c.kind === kind).length;
  const noun = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const text = [
    noun(count("aprobado"), "día aprobado", "días aprobados"),
    noun(count("pendiente"), "día por aprobar", "días por aprobar"),
    noun(count("festivo"), "festivo", "festivos"),
  ].filter((part) => !part.startsWith("0 "));
  return text.length > 0 ? text.join(", ") : "sin ausencias ni festivos";
}

/**
 * "Mi año": one row of days per month with the approved days, the requests
 * waiting for a decision, the holidays and the days off, and a legend. The
 * cells are decorative (`aria-hidden`); each month says what it holds in text.
 * The strip scrolls inside its card on a phone.
 */
export function TimeOffYearStrip({ year, requests, holidays, workDays }: TimeOffYearStripProps) {
  const months = yearStrip({ year, requests, holidays, workDays });
  return (
    <WidgetCard title={`Mi año ${year}`} icon={CalendarRange}>
      <div className="flex flex-col gap-3">
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Calendario de ${year}`}>
          <ul className="flex min-w-max flex-col gap-1.5">
            {months.map((m) => (
              <li key={m.month} className="flex items-center gap-3">
                <span className="w-24 shrink-0 text-sm capitalize text-muted-foreground">{formatMonthName(m.month)}</span>
                <span className="flex gap-0.5" aria-hidden>
                  {m.cells.map((cell) => (
                    <span key={cell.date} title={cell.label ?? undefined} className={`size-4 rounded-sm ${CELL_CLASS[cell.kind]}`} />
                  ))}
                </span>
                <span className="sr-only">{`${formatMonthName(m.month)}: ${summary(m.cells)}`}</span>
              </li>
            ))}
          </ul>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Leyenda">
          {LEGEND.map((item) => (
            <li key={item.kind} className="flex items-center gap-1.5">
              <span aria-hidden className={`size-3 rounded-sm ${CELL_CLASS[item.kind]}`} />
              {item.label}
            </li>
          ))}
        </ul>
      </div>
    </WidgetCard>
  );
}
