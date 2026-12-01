"use server";

import { toActionResult } from "@/lib/actions/action-result";
import type { ActionResult } from "@/lib/types/schedule";
import { revalidatePath } from "next/cache";

import { canManageTimeTracking, canViewTeamHours } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { clockIn, clockOut, listDayEntries, pauseWork, resumeWork } from "@/lib/time-tracking/clock";
import { localDate, mondayOf, weekDates } from "@/lib/time-tracking/local-time";
import { teamHoursReport } from "@/lib/time-tracking/report";
import {
  getTimeTrackingSettings,
  validateTimeTrackingSettings,
  writeTimeTrackingSettings,
} from "@/lib/time-tracking/settings";
import { todayStatus, trackingEnabled } from "@/lib/time-tracking/state";
import { weekHours } from "@/lib/time-tracking/week-hours";
import { weekTarget } from "@/lib/time-tracking/week-target";
import {
  ChangeLocationInputSchema,
  ClockInInputSchema,
  CorrectSegmentInputSchema,
  MySegmentsInputSchema,
} from "@/lib/time-tracking/work-location-inputs";
import {
  changeWorkLocation,
  correctSegment,
  mySegments,
  pickerData,
  resolveStartChoice,
  withLocation,
} from "@/lib/time-tracking/work-location-service";
import type {
  TeamHoursRow,
  TimeEntrySource,
  TimeTrackingSettings,
  TodayStatus,
  WeekHours,
} from "@/lib/types/redesign";
import type { MyDaySegments, SegmentView, WorkLocationChoice, WorkLocationPickerData } from "@/lib/types/work-location";
import { approvedAbsences } from "@/lib/vacations/approved-absences";
import { MyWeekHoursInputSchema, parseInput, TeamHoursInputSchema } from "@/lib/validation/redesign";

/**
 * Control de horario (redesign BE §7.7, §8.7, §9.5). Settings live in
 * `app_settings('time_tracking')`; the clock state machine and its
 * transactions in `lib/time-tracking/{state,clock}.ts`. Every clock action
 * works on the session's own entries only (the staff id never comes from
 * input). Errors are `"CODE: detail"` for `actionErrorText`: thrown by the reads,
 * returned as `{ ok: false, error }` by the writes (`ActionResult`).
 */

type Caller = { staffId: string; role: string };

async function requireCaller(): Promise<Caller> {
  const user = await requireCapabilityUser();
  return { staffId: user.member.id, role: user.access };
}

async function statusOf(caller: Caller, settings: TimeTrackingSettings, now: Date): Promise<TodayStatus> {
  if (!trackingEnabled(settings, caller.role)) return todayStatus({ entries: [], settings, role: caller.role, now });
  const entries = await listDayEntries(db, caller.staffId, localDate(now));
  return withLocation(todayStatus({ entries, settings, role: caller.role, now }), entries, db);
}

/** Settings and caller of a clock write; `DISABLED` when tracking is off or the caller is exempt. */
async function requireTracking(): Promise<{ caller: Caller; settings: TimeTrackingSettings }> {
  const caller = await requireCaller();
  const settings = await getTimeTrackingSettings();
  if (!trackingEnabled(settings, caller.role)) throw new Error("DISABLED: time tracking");
  return { caller, settings };
}

/** Org settings (seeded disabled). Auth: staff. */
export async function fetchTimeTrackingSettingsAction(): Promise<TimeTrackingSettings> {
  await requireCapabilityUser();
  return getTimeTrackingSettings();
}

/**
 * Auth: `canManageTimeTracking`. Errors: `FORBIDDEN`, `INVALID` (dayEnd ≤
 * dayStart; hoursPerDay ∉ 1–12; workDays empty or ∉ 0–6; unknown exempt role;
 * a changed `requiredFrom` earlier than tomorrow). Revalidates `/` (layout) only: the TimeClock
 * gate is server-rendered; Ajustes › Horario reads through TanStack Query (`ajustes.page('horario')`).
 */
export async function saveTimeTrackingSettingsAction(
  ...args: Parameters<typeof saveTimeTrackingSettingsActionImpl>
): Promise<ActionResult<Awaited<ReturnType<typeof saveTimeTrackingSettingsActionImpl>>>> {
  return toActionResult(() => saveTimeTrackingSettingsActionImpl(...args));
}

async function saveTimeTrackingSettingsActionImpl(input: TimeTrackingSettings): Promise<TimeTrackingSettings> {
  const user = await requireCapabilityUser();
  if (!canManageTimeTracking(user)) throw new Error("FORBIDDEN: time tracking settings");
  const previous = await getTimeTrackingSettings();
  const settings = validateTimeTrackingSettings(input, previous, new Date());
  await writeTimeTrackingSettings(settings);
  revalidatePath("/", "layout");
  return settings;
}

/** The caller's day (incl. `requiredFrom`, `hoursPerDay`). Auth: staff. */
export async function fetchMyTodayAction(): Promise<TodayStatus> {
  const caller = await requireCaller();
  const settings = await getTimeTrackingSettings();
  return statusOf(caller, settings, new Date());
}

/**
 * off | done → on. `location` answers "¿Dónde trabajas hoy?" (#1193); the
 * policy decides whether it is required. Errors: `DISABLED` (off or exempt),
 * `ALREADY_ON`, `LOCATION_REQUIRED`, `INVALID` (source, location, site, project).
 */
export async function clockInAction(
  ...args: Parameters<typeof clockInActionImpl>
): Promise<ActionResult<Awaited<ReturnType<typeof clockInActionImpl>>>> {
  return toActionResult(() => clockInActionImpl(...args));
}

async function clockInActionImpl(input: { source: TimeEntrySource; location?: WorkLocationChoice | null }): Promise<TodayStatus> {
  const { source, location } = parseInput(ClockInInputSchema, input);
  const { caller, settings } = await requireTracking();
  const choice = await resolveStartChoice(location, caller.staffId, db);
  await clockIn(db, caller.staffId, source, new Date(), choice);
  return statusOf(caller, settings, new Date());
}

/**
 * "Cambiar ubicación": closes the open segment and opens a contiguous one at
 * the current time. Errors: `DISABLED`, `NOT_ON`, `LOCATION_CHANGE_DISABLED`,
 * `INVALID`. The change is recorded in the entry's history.
 */
export async function changeLocationAction(
  ...args: Parameters<typeof changeLocationActionImpl>
): Promise<ActionResult<Awaited<ReturnType<typeof changeLocationActionImpl>>>> {
  return toActionResult(() => changeLocationActionImpl(...args));
}

async function changeLocationActionImpl(input: { location: WorkLocationChoice }): Promise<TodayStatus> {
  const { location } = parseInput(ChangeLocationInputSchema, input);
  const { caller, settings } = await requireTracking();
  await changeWorkLocation(db, caller.staffId, location, new Date(), "sidebar");
  return statusOf(caller, settings, new Date());
}

/** The places and policy the location picker needs (sidebar, login, Mi espacio). Auth: staff. */
export async function fetchWorkLocationPickerAction(): Promise<WorkLocationPickerData> {
  const caller = await requireCaller();
  return pickerData(caller.staffId, db);
}

/** The caller's own jornadas of a day with their segments (Mi espacio). Never takes a staff id. Auth: staff. */
export async function fetchMySegmentsAction(input: { date: string }): Promise<MyDaySegments> {
  const caller = await requireCaller();
  const { date } = parseInput(MySegmentsInputSchema, input);
  return mySegments(caller.staffId, date, db);
}

/**
 * Corrects where one of the caller's own segments took place (Mi espacio);
 * recorded in the entry's history. Errors: `NOT_FOUND`, `FORBIDDEN`, `INVALID`.
 */
export async function correctSegmentAction(
  ...args: Parameters<typeof correctSegmentActionImpl>
): Promise<ActionResult<SegmentView>> {
  return toActionResult(() => correctSegmentActionImpl(...args));
}

async function correctSegmentActionImpl(input: { segmentId: string; location: WorkLocationChoice }): Promise<SegmentView> {
  const caller = await requireCaller();
  const { segmentId, location } = parseInput(CorrectSegmentInputSchema, input);
  return correctSegment(db, caller.staffId, segmentId, location);
}

/** on → pausa. Errors: `NOT_ON`. */
export async function pauseWorkAction(
  ...args: Parameters<typeof pauseWorkActionImpl>
): Promise<ActionResult<Awaited<ReturnType<typeof pauseWorkActionImpl>>>> {
  return toActionResult(() => pauseWorkActionImpl(...args));
}

async function pauseWorkActionImpl(): Promise<TodayStatus> {
  const { caller, settings } = await requireTracking();
  await pauseWork(db, caller.staffId, new Date());
  return statusOf(caller, settings, new Date());
}

/** pausa → on. Errors: `NOT_ON`. */
export async function resumeWorkAction(
  ...args: Parameters<typeof resumeWorkActionImpl>
): Promise<ActionResult<Awaited<ReturnType<typeof resumeWorkActionImpl>>>> {
  return toActionResult(() => resumeWorkActionImpl(...args));
}

async function resumeWorkActionImpl(): Promise<TodayStatus> {
  const { caller, settings } = await requireTracking();
  await resumeWork(db, caller.staffId, new Date());
  return statusOf(caller, settings, new Date());
}

/** on | pausa → done (closes an open pause first). Errors: `NOT_ON`. */
export async function clockOutAction(
  ...args: Parameters<typeof clockOutActionImpl>
): Promise<ActionResult<Awaited<ReturnType<typeof clockOutActionImpl>>>> {
  return toActionResult(() => clockOutActionImpl(...args));
}

async function clockOutActionImpl(): Promise<TodayStatus> {
  const { caller, settings } = await requireTracking();
  await clockOut(db, caller.staffId, new Date());
  return statusOf(caller, settings, new Date());
}

/** Active, non-exempt staff for the week starting `weekStart` (a Monday). Auth: `canViewTeamHours`. Errors: `FORBIDDEN`, `INVALID`. */
export async function fetchTeamHoursAction(input: { weekStart: string }): Promise<TeamHoursRow[]> {
  const user = await requireCapabilityUser();
  if (!canViewTeamHours(user)) throw new Error("FORBIDDEN: team hours");
  const { weekStart } = parseInput(TeamHoursInputSchema, input);
  return teamHoursReport(db, weekStart, await getTimeTrackingSettings());
}

/**
 * The caller's week, Mon–Sun, with the report rules of BE §8.7: hours per
 * day after the lunch rule, and a target of `hoursPerDay` per work day minus
 * the days of approved vacations. `weekStart` (default: this Monday) must be
 * a Monday no later than this one; else `INVALID`. Perfil reads this week,
 * Mi espacio the previous two. Auth: staff.
 */
export async function fetchMyWeekHoursAction(input?: { weekStart?: string }): Promise<WeekHours> {
  const caller = await requireCaller();
  const parsed = parseInput(MyWeekHoursInputSchema, input ?? {});
  const thisMonday = mondayOf(localDate(new Date()));
  if (parsed.weekStart && parsed.weekStart > thisMonday) throw new Error("INVALID: weekStart");
  const settings = await getTimeTrackingSettings();
  const monday = parsed.weekStart ?? thisMonday;
  const dates = weekDates(monday);
  const [hours, absences] = await Promise.all([
    weekHours(db, [caller.staffId], monday, settings),
    approvedAbsences(db, { from: dates[0], to: dates[6], staffIds: [caller.staffId] }),
  ]);
  const mine = hours.get(caller.staffId);
  const byDate = new Map((mine?.days ?? []).map((day) => [day.date, day.hours]));
  const days = dates.map((date) => ({ date, hours: byDate.get(date) ?? 0 }));
  const total = Math.round(days.reduce((sum, day) => sum + day.hours, 0) * 100) / 100;
  const target = weekTarget(
    settings,
    monday,
    absences.filter((absence) => absence.staffId === caller.staffId),
  );
  return { days, total, target };
}
