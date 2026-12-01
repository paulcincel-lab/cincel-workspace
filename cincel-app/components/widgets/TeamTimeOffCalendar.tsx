"use client";

import { formatDay } from "@/components/biblioteca/vacation-format";
import { cn } from "@/lib/utils";
import {
  absenceCovers,
  isWeekend,
  type AbsenceTypeLegend,
  type TeamAbsenceEntry,
  type TeamPerson,
  type TeamTimeOffHoliday,
} from "@/lib/vacations/team-time-off";

/** Literal class names per chart slot, so Tailwind keeps them. */
const SOLID: Record<number, string> = {
  1: "bg-chart-1",
  2: "bg-chart-2",
  3: "bg-chart-3",
  4: "bg-chart-4",
  5: "bg-chart-5",
};
const SOFT: Record<number, string> = {
  1: "border border-dashed border-chart-1 bg-chart-1/25",
  2: "border border-dashed border-chart-2 bg-chart-2/25",
  3: "border border-dashed border-chart-3 bg-chart-3/25",
  4: "border border-dashed border-chart-4 bg-chart-4/25",
  5: "border border-dashed border-chart-5 bg-chart-5/25",
};
const MASKED_SOLID = "bg-muted-foreground";
const MASKED_SOFT = "border border-dashed border-muted-foreground bg-muted-foreground/25";

/** The hatch of a holiday, from the border token. */
const HATCH = { backgroundImage: "repeating-linear-gradient(135deg, var(--border) 0 2px, transparent 2px 6px)" } as const;

const WEEKDAY = ["D", "L", "M", "M", "J", "V", "S"];

export type TeamTimeOffCalendarProps = {
  /** "YYYY-MM-DD" of every column. */
  dates: string[];
  people: TeamPerson[];
  absences: TeamAbsenceEntry[];
  holidays: TeamTimeOffHoliday[];
  workDays: number[];
  types: AbsenceTypeLegend[];
  /** The name of the month, for the table caption. */
  label: string;
};

function dayParts(date: string): { day: number; weekday: string } {
  const d = new Date(`${date}T00:00:00Z`);
  return { day: d.getUTCDate(), weekday: WEEKDAY[d.getUTCDay()] ?? "" };
}

function blockClass(absence: TeamAbsenceEntry, slotOf: Map<string, number>): string {
  const slot = absence.typeId ? slotOf.get(absence.typeId) : undefined;
  const approved = absence.status === "aprobada";
  if (slot === undefined) return approved ? MASKED_SOLID : MASKED_SOFT;
  return approved ? (SOLID[slot] ?? MASKED_SOLID) : (SOFT[slot] ?? MASKED_SOFT);
}

/** Half days and hours take part of the cell: the top for the morning, the bottom for the afternoon. */
function blockShape(absence: TeamAbsenceEntry): string {
  if (absence.duration === "medio_dia") return absence.half === "pm" ? "h-1/2 self-end" : "h-1/2 self-start";
  if (absence.duration === "horas") return "h-1/3 self-center";
  return "h-full";
}

function statusText(status: TeamAbsenceEntry["status"]): string {
  if (status === "aprobada") return "aprobada";
  return status === "en_segunda_revision" ? "en segunda revisión" : "pendiente";
}

/**
 * The team calendar of a month: people by days, colored by absence type,
 * holidays hatched and weekends muted. Pending requests are dashed. The table
 * scrolls inside its own region, so a phone never scrolls the page sideways.
 * The type is already null for the people the viewer may not see it of; those
 * cells read "Ausencia".
 */
export function TeamTimeOffCalendar({ dates, people, absences, holidays, workDays, types, label }: TeamTimeOffCalendarProps) {
  const slotOf = new Map(types.map((t) => [t.id, t.colorSlot]));
  const holidayOf = new Map(holidays.map((h) => [h.date, h]));
  const byPerson = new Map<string, TeamAbsenceEntry[]>();
  for (const absence of absences) byPerson.set(absence.staffId, [...(byPerson.get(absence.staffId) ?? []), absence]);

  return (
    <div
      role="region"
      aria-label={`Calendario del equipo, ${label}`}
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-lg border border-border bg-card"
    >
      <table className="w-max min-w-full border-collapse text-xs">
        <caption className="sr-only">{`Ausencias del equipo en ${label}`}</caption>
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 min-w-36 border-b border-border bg-card px-3 py-2 text-left font-medium text-muted-foreground"
            >
              Persona
            </th>
            {dates.map((date) => {
              const { day, weekday } = dayParts(date);
              const holiday = holidayOf.get(date);
              const weekend = isWeekend(date, workDays);
              return (
                <th
                  key={date}
                  scope="col"
                  title={holiday?.name}
                  style={holiday ? HATCH : undefined}
                  className={cn(
                    "w-7 min-w-7 border-b border-border px-0 py-1 text-center font-normal tabular-nums",
                    weekend ? "bg-muted/50 text-muted-foreground" : "text-foreground",
                  )}
                >
                  <span className="block text-[10px] leading-3 text-muted-foreground">{weekday}</span>
                  <span className="block">{day}</span>
                  {holiday ? <span className="sr-only">{`, festivo: ${holiday.name}`}</span> : null}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {people.map((person) => {
            const own = byPerson.get(person.staffId) ?? [];
            return (
              <tr key={person.staffId}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 border-b border-border bg-card px-3 py-1.5 text-left font-medium text-foreground"
                >
                  <span className="block truncate">{person.name}</span>
                  {person.puesto ? <span className="block truncate font-normal text-muted-foreground">{person.puesto}</span> : null}
                </th>
                {dates.map((date) => {
                  const holiday = holidayOf.get(date);
                  const weekend = isWeekend(date, workDays);
                  const absence = own.find((a) => absenceCovers(a, date));
                  return (
                    <td
                      key={date}
                      style={holiday ? HATCH : undefined}
                      className={cn("h-9 border-b border-border p-0.5", weekend && "bg-muted/50")}
                    >
                      {absence && !weekend && !(holiday && !holiday.halfDay) ? (
                        <div className={cn("flex h-full w-full flex-col rounded-sm")}>
                          <span className={cn("block w-full rounded-sm", blockShape(absence), blockClass(absence, slotOf))} />
                          <span className="sr-only">
                            {`${person.name}, ${formatDay(date)}: ${absence.typeName ?? "ausencia"}, ${statusText(absence.status)}`}
                          </span>
                        </div>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export type CalendarLegendProps = {
  types: AbsenceTypeLegend[];
  /** Some visible absence has no type: add the neutral "Ausencia" entry. */
  hasMasked: boolean;
};

/** The legend under the calendar: types, pending, holiday and weekend. */
export function TeamTimeOffLegend({ types, hasMasked }: CalendarLegendProps) {
  return (
    <ul aria-label="Leyenda" className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
      {types.map((t) => (
        <li key={t.id} className="flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-3 rounded-sm", SOLID[t.colorSlot] ?? MASKED_SOLID)} />
          {t.name}
        </li>
      ))}
      {hasMasked ? (
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-3 rounded-sm", MASKED_SOLID)} />
          Ausencia
        </li>
      ) : null}
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className={cn("size-3 rounded-sm", MASKED_SOFT)} />
        Por aprobar
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" style={HATCH} className="size-3 rounded-sm border border-border" />
        Festivo
      </li>
      <li className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-3 rounded-sm border border-border bg-muted/50" />
        Fin de semana
      </li>
    </ul>
  );
}
