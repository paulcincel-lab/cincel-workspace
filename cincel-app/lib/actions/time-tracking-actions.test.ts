/**
 * Control de horario actions (redesign BE §7.7, §9.5, §16 Actions): auth and
 * error codes for allowed / denied roles, `DISABLED` for the disabled feature
 * and exempt roles, `INVALID` source, revalidation of the settings save, the
 * disabled `fetchMyTodayAction` shape, and the caller's Mon–Sun week.
 */
import { unwrapActions } from "@/tests/helpers/action-result";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TimeEntryRow } from "@/lib/repositories/time-entries-repository";
import { DEFAULT_TIME_TRACKING_SETTINGS, serializeTimeTrackingSettings } from "@/lib/time-tracking/settings";
import type { TimeTrackingSettings } from "@/lib/types/redesign";

const ADMIN = { member: { id: "staff-admin", role: "Administrador" }, access: "Administrador" };
const COLLABORATOR = { member: { id: "staff-colab", role: "Arquitecto" }, access: "Colaborador" };
const DIRECTOR = { member: { id: "staff-dir", role: "Director" }, access: "Dirección" };

const currentUser = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/auth/session", () => ({ requireCapabilityUser: vi.fn(async () => currentUser.value) }));
vi.mock("@/lib/auth/permissions", () => ({
  canManageTimeTracking: (user: { access?: string } | null) => user?.access === "Administrador",
}));

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/db/client", () => ({ db: { marker: "db" } }));

/** In-memory `app_settings('time_tracking')`. */
const settingsRow = vi.hoisted(() => ({ value: null as string | null }));
vi.mock("@/lib/repositories/app-settings-repository", () => ({
  getAppSetting: vi.fn(async () => settingsRow.value),
  setAppSetting: vi.fn(async (_key: string, value: string | null) => {
    settingsRow.value = value;
    return new Date();
  }),
}));

const clock = vi.hoisted(() => ({
  entries: [] as TimeEntryRow[],
  listDayEntries: vi.fn(async () => clock.entries),
  clockIn: vi.fn(async () => undefined),
  pauseWork: vi.fn(async () => undefined),
  resumeWork: vi.fn(async () => undefined),
  clockOut: vi.fn(async () => undefined),
}));
vi.mock("@/lib/time-tracking/clock", () => clock);

/** The work-location rules (#1193) have their own tests; here only how the actions call them. */
const location = vi.hoisted(() => ({
  withLocation: vi.fn(async (status: unknown) => status),
  resolveStartChoice: vi.fn(async () => null as unknown),
  changeWorkLocation: vi.fn(async () => []),
  pickerData: vi.fn(async () => ({ ask: "nunca" })),
  mySegments: vi.fn(async (_staffId: string, date: string) => ({ date, entries: [] })),
  correctSegment: vi.fn(async () => ({ id: "seg-1" })),
}));
vi.mock("@/lib/time-tracking/work-location-service", () => location);

const weekHours = vi.hoisted(() => vi.fn());
vi.mock("@/lib/time-tracking/week-hours", () => ({ weekHours }));
const approvedAbsences = vi.hoisted(() => vi.fn());
vi.mock("@/lib/vacations/approved-absences", () => ({ approvedAbsences }));

import * as timeTrackingActionsModule from "./time-tracking-actions";
import { IMPLEMENTED } from "./time-tracking-actions.flags";

const {
  clockInAction,
  changeLocationAction,
  clockOutAction,
  correctSegmentAction,
  fetchMySegmentsAction,
  fetchWorkLocationPickerAction,
  fetchMyTodayAction,
  fetchMyWeekHoursAction,
  fetchTimeTrackingSettingsAction,
  pauseWorkAction,
  resumeWorkAction,
  saveTimeTrackingSettingsAction,
} = unwrapActions(timeTrackingActionsModule);

/** Monday 2026-11-09, 10:00 in America/Mexico_City. */
const NOW = new Date("2026-11-09T10:00:00-06:00");

function settings(patch: Partial<TimeTrackingSettings> = {}): TimeTrackingSettings {
  return { ...DEFAULT_TIME_TRACKING_SETTINGS, workDays: [1, 2, 3, 4, 5], exemptRoles: [], ...patch };
}

function store(value: TimeTrackingSettings | null) {
  settingsRow.value = value === null ? null : serializeTimeTrackingSettings(value);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  currentUser.value = COLLABORATOR;
  clock.entries = [];
  store(settings({ enabled: true, requiredFrom: "2026-11-01" }));
  weekHours.mockResolvedValue(new Map());
  approvedAbsences.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("flags", () => {
  it("flips every action this file implements", () => {
    expect(IMPLEMENTED).toMatchObject({
      fetchTimeTrackingSettingsAction: true,
      saveTimeTrackingSettingsAction: true,
      fetchMyTodayAction: true,
      clockInAction: true,
      pauseWorkAction: true,
      resumeWorkAction: true,
      clockOutAction: true,
      fetchMyWeekHoursAction: true,
    });
  });
});

describe("fetchTimeTrackingSettingsAction", () => {
  it("returns the seeded defaults when no row exists", async () => {
    store(null);
    await expect(fetchTimeTrackingSettingsAction()).resolves.toEqual(DEFAULT_TIME_TRACKING_SETTINGS);
  });

  it("returns the stored settings to any staff", async () => {
    await expect(fetchTimeTrackingSettingsAction()).resolves.toMatchObject({ enabled: true, requiredFrom: "2026-11-01" });
  });

  it("requires a session", async () => {
    const { requireCapabilityUser } = await import("@/lib/auth/session");
    vi.mocked(requireCapabilityUser).mockRejectedValueOnce(new Error("FORBIDDEN"));
    await expect(fetchTimeTrackingSettingsAction()).rejects.toThrow(/^FORBIDDEN/);
  });
});

describe("saveTimeTrackingSettingsAction", () => {
  it("refuses non-managers with FORBIDDEN and writes nothing", async () => {
    for (const user of [COLLABORATOR, DIRECTOR]) {
      currentUser.value = user;
      await expect(saveTimeTrackingSettingsAction(settings({ hoursPerDay: 7 }))).rejects.toThrow(/^FORBIDDEN/);
    }
    const repo = await import("@/lib/repositories/app-settings-repository");
    expect(repo.setAppSetting).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("saves for an admin and revalidates only the layout (Horario reads through TanStack Query)", async () => {
    currentUser.value = ADMIN;
    const next = settings({ enabled: true, requiredFrom: "2026-11-01", hoursPerDay: 7, exemptRoles: ["Dirección"] });
    await expect(saveTimeTrackingSettingsAction(next)).resolves.toEqual(next);
    expect(JSON.parse(settingsRow.value!)).toEqual({ version: 1, data: next });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(revalidatePath).not.toHaveBeenCalledWith("/ajustes/horario");
  });

  it("rejects every INVALID rule", async () => {
    currentUser.value = ADMIN;
    const bad: Partial<TimeTrackingSettings>[] = [
      { dayStart: "18:00", dayEnd: "09:00" },
      { hoursPerDay: 13 },
      { workDays: [] },
      { workDays: [8] },
      { exemptRoles: ["Cliente"] },
      { requiredFrom: "2026-11-09" },
    ];
    for (const patch of bad) {
      await expect(saveTimeTrackingSettingsAction(settings({ requiredFrom: "2026-11-01", ...patch }))).rejects.toThrow(
        /^INVALID/,
      );
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("accepts a requiredFrom of tomorrow", async () => {
    currentUser.value = ADMIN;
    await expect(saveTimeTrackingSettingsAction(settings({ requiredFrom: "2026-11-10" }))).resolves.toMatchObject({
      requiredFrom: "2026-11-10",
    });
  });
});

describe("fetchMyTodayAction", () => {
  it("returns the disabled shape and reads no entries when the feature is off", async () => {
    store(null);
    await expect(fetchMyTodayAction()).resolves.toEqual({
      state: "off",
      startedAt: null,
      workedSeconds: 0,
      required: false,
      promptAtLogin: false,
      enabled: false,
      requiredFrom: null,
      hoursPerDay: 8,
    });
    expect(clock.listDayEntries).not.toHaveBeenCalled();
  });

  it("returns the caller's own day with requiredFrom and hoursPerDay", async () => {
    await expect(fetchMyTodayAction()).resolves.toMatchObject({
      state: "off",
      enabled: true,
      required: true,
      promptAtLogin: true,
      requiredFrom: "2026-11-01",
      hoursPerDay: 8,
    });
    expect(clock.listDayEntries).toHaveBeenCalledWith({ marker: "db" }, "staff-colab", "2026-11-09");
  });

  it("is disabled for an exempt role", async () => {
    store(settings({ enabled: true, exemptRoles: ["Dirección"] }));
    currentUser.value = DIRECTOR;
    await expect(fetchMyTodayAction()).resolves.toMatchObject({ enabled: false, required: false, promptAtLogin: false });
  });
});

describe("clock writes", () => {
  const writes = [
    ["clockInAction", () => clockInAction({ source: "sidebar" }), clock.clockIn],
    ["pauseWorkAction", () => pauseWorkAction(), clock.pauseWork],
    ["resumeWorkAction", () => resumeWorkAction(), clock.resumeWork],
    ["clockOutAction", () => clockOutAction(), clock.clockOut],
  ] as const;

  for (const [name, call, impl] of writes) {
    it(`${name} throws DISABLED when the feature is off`, async () => {
      store(settings({ enabled: false }));
      await expect(call()).rejects.toThrow(/^DISABLED/);
      expect(impl).not.toHaveBeenCalled();
    });

    it(`${name} throws DISABLED for an exempt role`, async () => {
      store(settings({ enabled: true, exemptRoles: ["Dirección"] }));
      currentUser.value = DIRECTOR;
      await expect(call()).rejects.toThrow(/^DISABLED/);
      expect(impl).not.toHaveBeenCalled();
    });

    it(`${name} runs on the session's own staff id for any staff role`, async () => {
      for (const user of [COLLABORATOR, ADMIN, DIRECTOR]) {
        currentUser.value = user;
        await call();
        expect(impl).toHaveBeenLastCalledWith({ marker: "db" }, user.member.id, ...(name === "clockInAction" ? ["sidebar", NOW, null] : [NOW]));
      }
    });
  }

  it("clockInAction passes the validated location to the clock", async () => {
    location.resolveStartChoice.mockResolvedValueOnce({ kind: "home_office", siteId: null, projectId: null, otherLabel: null, verification: "sin_verificar" });
    await clockInAction({ source: "login", location: { kind: "home_office" } });
    expect(location.resolveStartChoice).toHaveBeenCalledWith({ kind: "home_office" }, "staff-colab", { marker: "db" });
    expect(clock.clockIn).toHaveBeenLastCalledWith({ marker: "db" }, "staff-colab", "login", NOW, expect.objectContaining({ kind: "home_office" }));
  });

  it("clockInAction starts nothing when the policy refuses the missing location", async () => {
    location.resolveStartChoice.mockRejectedValueOnce(new Error("LOCATION_REQUIRED: ¿Dónde trabajas hoy?"));
    await expect(clockInAction({ source: "sidebar" })).rejects.toThrow(/^LOCATION_REQUIRED/);
    expect(clock.clockIn).not.toHaveBeenCalled();
  });

  it("clockInAction rejects an invalid location shape with INVALID", async () => {
    await expect(clockInAction({ source: "sidebar", location: { kind: "casa" as never } })).rejects.toThrow(/^INVALID/);
    await expect(clockInAction({ source: "sidebar", location: { kind: "obra", projectId: "no-uuid" } })).rejects.toThrow(/^INVALID/);
    expect(clock.clockIn).not.toHaveBeenCalled();
  });

  it("clockInAction rejects an unknown source with INVALID", async () => {
    await expect(clockInAction({ source: "email" as never })).rejects.toThrow(/^INVALID/);
    expect(clock.clockIn).not.toHaveBeenCalled();
  });

  it("passes ALREADY_ON / NOT_ON through", async () => {
    clock.clockIn.mockRejectedValueOnce(new Error("ALREADY_ON"));
    await expect(clockInAction({ source: "login" })).rejects.toThrow(/^ALREADY_ON/);
    clock.pauseWork.mockRejectedValueOnce(new Error("NOT_ON"));
    await expect(pauseWorkAction()).rejects.toThrow(/^NOT_ON/);
  });

  it("returns the new status from the caller's entries", async () => {
    clock.clockIn.mockImplementationOnce(async () => {
      clock.entries = [
        {
          id: "e1",
          staffId: "staff-colab",
          workDate: "2026-11-09",
          startedAt: new Date("2026-11-09T09:00:00-06:00"),
          endedAt: null,
          pauses: [],
          source: "sidebar",
          locationKind: null,
          closedBy: null,
          flagged: false,
          note: null,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ];
    });
    await expect(clockInAction({ source: "sidebar" })).resolves.toMatchObject({
      state: "on",
      workedSeconds: 3600,
      promptAtLogin: false,
      enabled: true,
    });
  });
});

describe("work location actions (#1193)", () => {
  const PROJECT = "7f2b3c1a-0d4e-4f6a-8b9c-1a2b3c4d5e6f";

  it("changeLocationAction changes the caller's own jornada and returns the status", async () => {
    await changeLocationAction({ location: { kind: "obra", projectId: PROJECT } });
    expect(location.changeWorkLocation).toHaveBeenCalledWith({ marker: "db" }, "staff-colab", { kind: "obra", projectId: PROJECT }, NOW, "sidebar");
    expect(location.withLocation).toHaveBeenCalled();
  });

  it("changeLocationAction needs tracking on and a valid answer", async () => {
    store(settings({ enabled: false }));
    await expect(changeLocationAction({ location: { kind: "home_office" } })).rejects.toThrow(/^DISABLED/);
    store(settings({ enabled: true }));
    await expect(changeLocationAction({ location: { kind: "nowhere" as never } })).rejects.toThrow(/^INVALID/);
    expect(location.changeWorkLocation).not.toHaveBeenCalled();
  });

  it("changeLocationAction passes NOT_ON and LOCATION_CHANGE_DISABLED through", async () => {
    location.changeWorkLocation.mockRejectedValueOnce(new Error("NOT_ON"));
    await expect(changeLocationAction({ location: { kind: "home_office" } })).rejects.toThrow(/^NOT_ON/);
    location.changeWorkLocation.mockRejectedValueOnce(new Error("LOCATION_CHANGE_DISABLED: ubicación"));
    await expect(changeLocationAction({ location: { kind: "home_office" } })).rejects.toThrow(/^LOCATION_CHANGE_DISABLED/);
  });

  it("the picker and the segments read with the session's own staff id, never an input", async () => {
    await fetchWorkLocationPickerAction();
    expect(location.pickerData).toHaveBeenCalledWith("staff-colab", { marker: "db" });
    await fetchMySegmentsAction({ date: "2026-11-09", staffId: "staff-admin" } as never);
    expect(location.mySegments).toHaveBeenCalledWith("staff-colab", "2026-11-09", { marker: "db" });
    await expect(fetchMySegmentsAction({ date: "ayer" })).rejects.toThrow(/^INVALID/);
  });

  it("correctSegmentAction corrects as the session's staff and validates the input", async () => {
    const segmentId = "9d1c5e2b-3a4f-4b6c-8d7e-0f1a2b3c4d5e";
    await correctSegmentAction({ segmentId, location: { kind: "home_office" } });
    expect(location.correctSegment).toHaveBeenCalledWith({ marker: "db" }, "staff-colab", segmentId, { kind: "home_office" });
    await expect(correctSegmentAction({ segmentId: "x", location: { kind: "home_office" } })).rejects.toThrow(/^INVALID/);
  });
});

describe("fetchMyWeekHoursAction", () => {
  it("returns the caller's Mon–Sun week with the target minus approved vacations", async () => {
    weekHours.mockResolvedValue(
      new Map([
        [
          "staff-colab",
          {
            days: [
              { date: "2026-11-09", hours: 8 },
              { date: "2026-11-10", hours: 7.5 },
            ],
            total: 15.5,
          },
        ],
      ]),
    );
    approvedAbsences.mockResolvedValue([{ staffId: "staff-colab", from: "2026-11-12", to: "2026-11-16", kind: "vacaciones" }]);

    const week = await fetchMyWeekHoursAction();

    expect(weekHours).toHaveBeenCalledWith({ marker: "db" }, ["staff-colab"], "2026-11-09", expect.any(Object));
    expect(approvedAbsences).toHaveBeenCalledWith({ marker: "db" }, {
      from: "2026-11-09",
      to: "2026-11-15",
      staffIds: ["staff-colab"],
    });
    expect(week.days.map((day) => day.date)).toEqual([
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
      "2026-11-14",
      "2026-11-15",
    ]);
    expect(week.days.slice(0, 3).map((day) => day.hours)).toEqual([8, 7.5, 0]);
    expect(week.total).toBe(15.5);
    // Mon–Fri are work days; Thu and Fri are covered by the vacation.
    expect(week.target).toBe(24);
  });

  it("defaults to this week", async () => {
    await fetchMyWeekHoursAction();
    await fetchMyWeekHoursAction({});
    expect(weekHours).toHaveBeenNthCalledWith(1, { marker: "db" }, ["staff-colab"], "2026-11-09", expect.any(Object));
    expect(weekHours).toHaveBeenNthCalledWith(2, { marker: "db" }, ["staff-colab"], "2026-11-09", expect.any(Object));
  });

  it("weekStart must be a past or current Monday", async () => {
    const week = await fetchMyWeekHoursAction({ weekStart: "2026-11-02" });
    expect(weekHours).toHaveBeenCalledWith({ marker: "db" }, ["staff-colab"], "2026-11-02", expect.any(Object));
    expect(week.days[0]?.date).toBe("2026-11-02");
    expect(week.days[6]?.date).toBe("2026-11-08");
    await expect(fetchMyWeekHoursAction({ weekStart: "2026-11-09" })).resolves.toMatchObject({ total: 0 });
    // Not a Monday, a future week, not a date.
    await expect(fetchMyWeekHoursAction({ weekStart: "2026-11-03" })).rejects.toThrow(/^INVALID/);
    await expect(fetchMyWeekHoursAction({ weekStart: "2026-11-16" })).rejects.toThrow(/^INVALID/);
    await expect(fetchMyWeekHoursAction({ weekStart: "lunes" })).rejects.toThrow(/^INVALID/);
  });

  it("ignores another person's absences", async () => {
    approvedAbsences.mockResolvedValue([{ staffId: "someone-else", from: "2026-11-09", to: "2026-11-15", kind: "vacaciones" }]);
    await expect(fetchMyWeekHoursAction()).resolves.toMatchObject({ total: 0, target: 40 });
  });
});

describe("ActionResult (user-facing mutations)", () => {
  it("clock writes return { ok: false, error } with the code instead of throwing", async () => {
    store(settings({ enabled: false }));
    await expect(timeTrackingActionsModule.clockInAction({ source: "sidebar" })).resolves.toEqual({
      ok: false,
      error: "DISABLED: time tracking",
    });
    await expect(timeTrackingActionsModule.pauseWorkAction()).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/^DISABLED/) });
    await expect(timeTrackingActionsModule.resumeWorkAction()).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/^DISABLED/) });
    await expect(timeTrackingActionsModule.clockOutAction()).resolves.toMatchObject({ ok: false, error: expect.stringMatching(/^DISABLED/) });
  });

  it("a clock write returns { ok: true, data } with the new status", async () => {
    const result = await timeTrackingActionsModule.clockInAction({ source: "sidebar" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toMatchObject({ enabled: true });
  });

  it("saveTimeTrackingSettingsAction returns FORBIDDEN for non-managers", async () => {
    await expect(timeTrackingActionsModule.saveTimeTrackingSettingsAction(settings({ hoursPerDay: 7 }))).resolves.toEqual({
      ok: false,
      error: "FORBIDDEN: time tracking settings",
    });
  });
});
