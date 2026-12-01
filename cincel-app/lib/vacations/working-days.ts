/**
 * Working-day counting of a request (#1192): leaves out the days that are not
 * `workDays` and the holidays; a half day is 0.5 and hours convert with
 * `hoursPerDay`. Pure and client-safe. The existing `workDaysInRange` in
 * `balance.ts` keeps serving today's flow.
 */
import { addDays, calendarDaysInRange } from "@/lib/vacations/balance";
import type { Holiday, VacationDaysInput } from "@/lib/types/vacations-v2";

type HolidayLike = Pick<Holiday, "date" | "halfDay">;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function dayOfWeek(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/**
 * How much of `date` is a working day: 1 for a normal work day, 0.5 on a half
 * day holiday, 0 on a full holiday or a day that is not in `workDays`.
 */
export function workDayWeight(date: string, workDays: number[], holidays: HolidayLike[]): number {
  if (!workDays.includes(dayOfWeek(date))) return 0;
  const onDate = holidays.filter((h) => h.date === date);
  if (onDate.length === 0) return 1;
  return onDate.some((h) => !h.halfDay) ? 0 : 0.5;
}

/** Minutes since midnight of a `HH:MM` or `HH:MM:SS` time; NaN when it is not one. */
function minutesOf(time: string | undefined): number {
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time ?? "");
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** The dates of `[from, to]` (both included) with the weight each one takes off the calendar. */
export function workDayWeights(
  from: string,
  to: string,
  workDays: number[],
  holidays: HolidayLike[],
): { date: string; weight: number }[] {
  const total = calendarDaysInRange(from, to);
  const out: { date: string; weight: number }[] = [];
  for (let i = 0; i < total; i++) {
    const date = addDays(from, i);
    const weight = workDayWeight(date, workDays, holidays);
    if (weight > 0) out.push({ date, weight });
  }
  return out;
}

/**
 * Days a request takes:
 * - `dia`: the working days of `[from, to]`, a half day holiday counting 0.5;
 * - `medio_dia`: 0.5 on `from` (at most what that day still has to work);
 * - `horas`: `fromTime`–`toTime` over `hoursPerDay` on `from`, at most the
 *   working part of that day, rounded to two decimals.
 * Half days and hours use only `from`; they are single-day requests.
 */
export function countVacationDays(input: VacationDaysInput): number {
  const { from, to, duration, workDays, holidays } = input;
  if (duration === "dia") {
    return round2(workDayWeights(from, to, workDays, holidays).reduce((sum, d) => sum + d.weight, 0));
  }
  const weight = workDayWeight(from, workDays, holidays);
  if (weight === 0) return 0;
  if (duration === "medio_dia") return Math.min(0.5, weight);
  if (!(input.hoursPerDay > 0)) return 0;
  const minutes = minutesOf(input.toTime) - minutesOf(input.fromTime);
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return round2(Math.min(weight, minutes / 60 / input.hoursPerDay));
}

/**
 * The dates an absence really takes (weekends and holidays left out) for the
 * team calendar and the year strip. A half day or hours request is its `from`.
 */
export function absenceDates(
  absence: Pick<VacationDaysInput, "from" | "to" | "duration">,
  workDays: number[],
  holidays: HolidayLike[],
): string[] {
  if (absence.duration !== "dia") {
    return workDayWeight(absence.from, workDays, holidays) > 0 ? [absence.from] : [];
  }
  return workDayWeights(absence.from, absence.to, workDays, holidays).map((d) => d.date);
}
