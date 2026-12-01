/**
 * Tiempo libre del equipo (#1192): pure helpers behind the approvers' queue
 * and the team calendar. Conflict checks, coverage by área, the privacy mask
 * of the absence type and the filters. Plain module, client-safe.
 */
import { addDays, calendarDaysInRange } from "@/lib/vacations/balance";
import type { VacationDuration, VacationHalf } from "@/lib/types/vacations-v2";

/** Statuses that appear on the team calendar and in the queue. */
export type TeamTimeOffStatus = "pendiente" | "en_segunda_revision" | "aprobada";

export type TeamTimeOffViewer = { staffId: string; canDecide: boolean };

/** One person of the team calendar. `areas` are the etapas their puestos work in. */
export type TeamPerson = { staffId: string; name: string; puesto: string | null; areas: string[] };

/** The label of a person with no área. */
export const NO_AREA_LABEL = "Sin área";

/**
 * One absence on the calendar. `typeId` and `typeName` are null when the
 * viewer may not see the type (everyone but the requester and the deciders).
 */
export type TeamAbsenceEntry = {
  id: string;
  staffId: string;
  from: string;
  to: string;
  days: number;
  duration: VacationDuration;
  half: VacationHalf | null;
  status: TeamTimeOffStatus;
  typeId: string | null;
  typeName: string | null;
};

export type AbsenceTypeLegend = { id: string; name: string; colorSlot: number };

export type TimeOffConflict =
  | {
      kind: "area";
      area: string;
      /** Teammates of the same área who are out on an overlapping day. */
      names: string[];
      /** The most people out at once in the range, the requester included. */
      peakOut: number;
      total: number;
      /** `peakOut` is above the policy's `maxAreaOut`. */
      overLimit: boolean;
    }
  | { kind: "entrega"; projectName: string; date: string };

export type TimeOffQueueItem = {
  id: string;
  staffId: string;
  name: string;
  puesto: string | null;
  areas: string[];
  from: string;
  to: string;
  days: number;
  duration: VacationDuration;
  half: VacationHalf | null;
  fromTime: string | null;
  toTime: string | null;
  comment: string;
  typeId: string | null;
  typeName: string | null;
  hasAttachment: boolean;
  status: "pendiente" | "en_segunda_revision";
  /** Which decision this request waits for. */
  level: 1 | 2;
  /** Approving now sends the request to a second approver instead of approving it. */
  sendsToSecondLevel: boolean;
  /** Who made the first decision, while the request is in second review. */
  firstDeciderId: string | null;
  firstDeciderName: string | null;
  requestedAt: string;
  /** What the person would have left after this request, null when the type does not deduct vacation. */
  balanceAfter: number | null;
  conflicts: TimeOffConflict[];
  /** The viewer may decide this request now: not their own, and not the first decider in second review. */
  canDecide: boolean;
};

export type TeamTimeOffHoliday = { date: string; name: string; halfDay: boolean };

export type TeamTimeOffData = {
  viewer: TeamTimeOffViewer;
  /** "YYYY-MM" of the calendar. */
  month: string;
  /** `TimeTrackingSettings.workDays` (0 = domingo … 6 = sábado). */
  workDays: number[];
  holidays: TeamTimeOffHoliday[];
  people: TeamPerson[];
  absences: TeamAbsenceEntry[];
  /** The legend: the visible types for deciders and the requester's own, else a single "Ausencia". */
  types: AbsenceTypeLegend[];
  /** Pending and in-review requests; empty for a viewer who may not decide. */
  queue: TimeOffQueueItem[];
  /** The policy's cap of people out at once from one área; null = none. */
  maxAreaOut: number | null;
};

/** The chart slots (`--chart-1` … `--chart-5`) the types take, in order. */
export const TYPE_COLOR_SLOTS = 5;

/** The slot (1-5) of the `index`th type. */
export function typeColorSlot(index: number): number {
  return (index % TYPE_COLOR_SLOTS) + 1;
}

/**
 * The privacy rule of the absence type: only the requester and the deciders
 * see it; everyone else gets `null` (shown as "Ausencia").
 */
export function canSeeAbsenceType(viewer: TeamTimeOffViewer, ownerStaffId: string): boolean {
  return viewer.canDecide || viewer.staffId === ownerStaffId;
}

/** Strips the type of an absence the viewer may not see. */
export function maskAbsenceType<T extends { staffId: string; typeId: string | null; typeName: string | null }>(
  viewer: TeamTimeOffViewer,
  row: T,
): T {
  return canSeeAbsenceType(viewer, row.staffId) ? row : { ...row, typeId: null, typeName: null };
}

/** Which absences the viewer sees: the approved ones, plus pending ones for deciders and for the owner. */
export function isAbsenceVisible(viewer: TeamTimeOffViewer, row: { staffId: string; status: TeamTimeOffStatus }): boolean {
  if (row.status === "aprobada") return true;
  return viewer.canDecide || viewer.staffId === row.staffId;
}

/** The areas of a person, "Sin área" when none. */
export function areasOf(person: Pick<TeamPerson, "areas">): string[] {
  return person.areas.length > 0 ? person.areas : [NO_AREA_LABEL];
}

/** The dates of `"YYYY-MM"`. */
export function monthDates(month: string): string[] {
  const from = `${month}-01`;
  const next = new Date(`${from}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const total = calendarDaysInRange(from, addDays(next.toISOString().slice(0, 10), -1));
  return Array.from({ length: total }, (_, i) => addDays(from, i));
}

/** "2026-11" moved `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + delta);
  return date.toISOString().slice(0, 7);
}

export function isWeekend(date: string, workDays: number[]): boolean {
  return !workDays.includes(new Date(`${date}T00:00:00Z`).getUTCDay());
}

/** An absence covers `date` when it is inside its range. */
export function absenceCovers(absence: Pick<TeamAbsenceEntry, "from" | "to">, date: string): boolean {
  return absence.from <= date && date <= absence.to;
}

/** The dates of `[from, to]` that are not weekends and not full holidays. */
function workingDatesOf(from: string, to: string, workDays: number[], holidays: TeamTimeOffHoliday[]): string[] {
  const fullHolidays = new Set(holidays.filter((h) => !h.halfDay).map((h) => h.date));
  const out: string[] = [];
  const total = calendarDaysInRange(from, to);
  for (let i = 0; i < total; i++) {
    const date = addDays(from, i);
    if (!isWeekend(date, workDays) && !fullHolidays.has(date)) out.push(date);
  }
  return out;
}

export type CoverageRow = {
  area: string;
  total: number;
  /** The day with the most people out. */
  date: string;
  out: number;
  names: string[];
};

/**
 * Coverage by área: for each área, the working day of the range with the most
 * people out (approved absences only) and how many of the área there are.
 * Áreas where nobody is out are left out. Biggest gap first.
 */
export function coverageByArea(input: {
  people: TeamPerson[];
  absences: TeamAbsenceEntry[];
  dates: string[];
  workDays: number[];
  holidays: TeamTimeOffHoliday[];
}): CoverageRow[] {
  const { people, absences, dates, workDays, holidays } = input;
  const approved = absences.filter((a) => a.status === "aprobada");
  const members = new Map<string, TeamPerson[]>();
  for (const person of people) {
    for (const area of areasOf(person)) {
      const list = members.get(area) ?? [];
      list.push(person);
      members.set(area, list);
    }
  }
  const workingDates = new Set(workingDatesOf(dates[0] ?? "", dates[dates.length - 1] ?? "", workDays, holidays));
  const rows: CoverageRow[] = [];
  for (const [area, list] of members) {
    let best: CoverageRow | null = null;
    for (const date of dates) {
      if (!workingDates.has(date)) continue;
      const names = list
        .filter((p) => approved.some((a) => a.staffId === p.staffId && absenceCovers(a, date)))
        .map((p) => p.name);
      if (names.length > 0 && (best === null || names.length > best.out)) {
        best = { area, total: list.length, date, out: names.length, names };
      }
    }
    if (best) rows.push(best);
  }
  return rows.sort((a, b) => b.out / b.total - a.out / a.total || a.area.localeCompare(b.area, "es"));
}

/**
 * The overlap of a request with teammates of the same área: for each área of
 * the requester with someone out on a day of the range, the people out and the
 * peak count (the requester included). `others` are the approved and pending
 * absences of other people.
 */
export function areaConflicts(input: {
  request: { staffId: string; from: string; to: string };
  people: TeamPerson[];
  others: Array<Pick<TeamAbsenceEntry, "staffId" | "from" | "to">>;
  workDays: number[];
  holidays: TeamTimeOffHoliday[];
  maxAreaOut: number | null;
}): TimeOffConflict[] {
  const { request, people, others, workDays, holidays, maxAreaOut } = input;
  const requester = people.find((p) => p.staffId === request.staffId);
  if (!requester) return [];
  const dates = workingDatesOf(request.from, request.to, workDays, holidays);
  const out: TimeOffConflict[] = [];
  for (const area of areasOf(requester)) {
    const mates = people.filter((p) => p.staffId !== request.staffId && areasOf(p).includes(area));
    const names = new Set<string>();
    let peak = 0;
    for (const date of dates) {
      const away = mates.filter((p) => others.some((a) => a.staffId === p.staffId && absenceCovers(a, date)));
      away.forEach((p) => names.add(p.name));
      peak = Math.max(peak, away.length);
    }
    if (names.size === 0) continue;
    const peakOut = peak + 1;
    out.push({
      kind: "area",
      area,
      names: [...names].sort((a, b) => a.localeCompare(b, "es")),
      peakOut,
      total: mates.length + 1,
      overLimit: maxAreaOut !== null && peakOut > maxAreaOut,
    });
  }
  return out;
}

/** The deliveries (project end dates) that fall inside a request, as conflicts. */
export function deliveryConflicts(
  request: { from: string; to: string },
  deliveries: Array<{ projectName: string; date: string }>,
): TimeOffConflict[] {
  return deliveries
    .filter((d) => d.date >= request.from && d.date <= request.to)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({ kind: "entrega" as const, projectName: d.projectName, date: d.date }));
}

export type TeamTimeOffFilters = {
  /** null = every área / puesto / type. */
  area: string | null;
  puesto: string | null;
  typeId: string | null;
};

export const NO_FILTERS: TeamTimeOffFilters = { area: null, puesto: null, typeId: null };

/** The people left by the Área and Puesto filters, in the order given. */
export function filterPeople(people: TeamPerson[], filters: TeamTimeOffFilters): TeamPerson[] {
  return people.filter(
    (p) => (filters.area === null || areasOf(p).includes(filters.area)) && (filters.puesto === null || p.puesto === filters.puesto),
  );
}

/**
 * The Tipo filter: only the absences of that type stay. A viewer who cannot
 * see types (`typeId` null) never matches a type, so the filter is a no-op for
 * the masked rows of other people.
 */
export function filterAbsences(absences: TeamAbsenceEntry[], filters: TeamTimeOffFilters): TeamAbsenceEntry[] {
  if (filters.typeId === null) return absences;
  return absences.filter((a) => a.typeId === filters.typeId);
}

/** The distinct, sorted options of the Área and Puesto selects. */
export function filterOptions(people: TeamPerson[]): { areas: string[]; puestos: string[] } {
  const areas = new Set<string>();
  const puestos = new Set<string>();
  for (const person of people) {
    areasOf(person).forEach((a) => areas.add(a));
    if (person.puesto) puestos.add(person.puesto);
  }
  const sort = (set: Set<string>) => [...set].sort((a, b) => a.localeCompare(b, "es"));
  return { areas: sort(areas), puestos: sort(puestos) };
}

/**
 * The request of the queue after the viewer's decision: the status that comes
 * next. A first approval above the second-level threshold goes to
 * `en_segunda_revision`; a rejection always ends the request.
 */
export function nextStatusAfterDecision(input: {
  status: "pendiente" | "en_segunda_revision";
  decision: "aprobada" | "rechazada";
  days: number;
  secondLevelAboveDays: number | null;
}): "en_segunda_revision" | "aprobada" | "rechazada" {
  if (input.decision === "rechazada") return "rechazada";
  if (input.status === "en_segunda_revision") return "aprobada";
  const second = input.secondLevelAboveDays;
  return second !== null && input.days > second ? "en_segunda_revision" : "aprobada";
}
