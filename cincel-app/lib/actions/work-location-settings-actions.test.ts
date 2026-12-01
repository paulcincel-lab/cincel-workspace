// @vitest-environment node
/**
 * Ajustes › Ubicaciones actions (#1193): Administrador only, zod input,
 * history for every change, the obras following the toggle, and defaults
 * that only keep a site for an office.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_WORK_LOCATION_SETTINGS } from "@/lib/time-tracking/work-location-settings";

const ADMIN = { member: { id: "staff-admin" }, access: "Administrador" };
const DIRECTOR = { member: { id: "staff-dir" }, access: "Dirección" };
const SITE = "11111111-1111-4111-8111-111111111111";
const STAFF = "22222222-2222-4222-8222-222222222222";
const POSITION = "33333333-3333-4333-8333-333333333333";

const currentUser = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/auth/session", () => ({ requireCapabilityUser: vi.fn(async () => currentUser.value) }));
vi.mock("@/lib/auth/permissions", () => ({
  canManageTimeTracking: (user: { access?: string } | null) => user?.access === "Administrador",
}));
vi.mock("@/lib/db/client", () => ({ db: { transaction: async (run: (tx: unknown) => unknown) => run({ marker: "tx" }) } }));

const recordChange = vi.hoisted(() => vi.fn(async (_event: unknown, _tx?: unknown) => undefined));
vi.mock("@/lib/repositories/history-repository", () => ({ recordChange }));

const repo = vi.hoisted(() => ({
  getWorkLocationSettings: vi.fn(),
  saveWorkLocationSettings: vi.fn(async () => undefined),
  syncObraSites: vi.fn(async () => 2),
  getWorkSite: vi.fn(),
  upsertWorkSite: vi.fn(),
  staffExists: vi.fn(async () => true),
  positionExists: vi.fn(async () => true),
  getStaffWorkDefaults: vi.fn(async () => null),
  upsertStaffWorkDefaults: vi.fn(),
  upsertManyStaffWorkDefaults: vi.fn(async () => undefined),
  listStaffIdsOfPosition: vi.fn(async () => ["a", "b"]),
}));
vi.mock("@/lib/repositories/work-site-repository", () => repo);

import {
  applyPositionWorkDefaultsAction,
  saveStaffWorkDefaultsAction,
  saveWorkLocationSettingsAction,
  saveWorkSiteAction,
  syncObraSitesAction,
} from "./work-location-settings-actions";

const office = { id: SITE, name: "Estudio", address: "Calle 1", kind: "oficina", projectId: null, radiusM: 150, lat: null, lng: null, active: true };

beforeEach(() => {
  vi.clearAllMocks();
  currentUser.value = ADMIN;
  repo.getWorkLocationSettings.mockResolvedValue(DEFAULT_WORK_LOCATION_SETTINGS);
  repo.getWorkSite.mockResolvedValue(office);
  repo.upsertWorkSite.mockImplementation(async (input: object) => ({ ...office, ...input }));
  repo.upsertStaffWorkDefaults.mockImplementation(async (input: object) => input);
});

describe("access", () => {
  it("answers FORBIDDEN to anyone but Administrador, on every action", async () => {
    currentUser.value = DIRECTOR;
    const results = await Promise.all([
      saveWorkLocationSettingsAction(DEFAULT_WORK_LOCATION_SETTINGS),
      saveWorkSiteAction({ name: "x", address: null, radiusM: 100, lat: null, lng: null, active: true }),
      syncObraSitesAction({}),
      saveStaffWorkDefaultsAction({ staffId: STAFF, defaultKind: null, defaultSiteId: null, homeOfficeDaysPerWeek: null }),
      applyPositionWorkDefaultsAction({ positionId: POSITION, defaultKind: null, defaultSiteId: null, homeOfficeDaysPerWeek: null }),
    ]);
    for (const result of results) expect(result).toMatchObject({ ok: false, error: expect.stringContaining("FORBIDDEN") });
    expect(repo.saveWorkLocationSettings).not.toHaveBeenCalled();
  });
});

describe("saveWorkLocationSettingsAction", () => {
  it("saves, records one event per changed field and syncs the obras with the toggle", async () => {
    const next = { ...DEFAULT_WORK_LOCATION_SETTINGS, ask: "siempre" as const, useProjectAddressAsSite: false };
    const result = await saveWorkLocationSettingsAction(next);
    expect(result).toEqual({ ok: true, data: next });
    expect(repo.saveWorkLocationSettings).toHaveBeenCalledWith(next, expect.anything());
    expect(repo.syncObraSites).toHaveBeenCalledWith(false, expect.anything());
    const fields = recordChange.mock.calls.map(([event]) => (event as { field: string }).field);
    expect(fields).toEqual(["work_location.ask", "work_location.use_project_address_as_site"]);
  });

  it("records nothing when nothing changed", async () => {
    await saveWorkLocationSettingsAction({ ...DEFAULT_WORK_LOCATION_SETTINGS, useProjectAddressAsSite: true });
    expect(recordChange).not.toHaveBeenCalled();
  });

  it("rejects an unknown rule", async () => {
    const result = await saveWorkLocationSettingsAction({ ...DEFAULT_WORK_LOCATION_SETTINGS, ask: "a veces" as never });
    expect(result.ok).toBe(false);
    expect(repo.saveWorkLocationSettings).not.toHaveBeenCalled();
  });
});

describe("saveWorkSiteAction", () => {
  it("creates an office and records it", async () => {
    repo.getWorkSite.mockResolvedValue(null);
    const result = await saveWorkSiteAction({ name: " Taller ", address: "", radiusM: 200, lat: 19.4, lng: -99.1, active: true });
    expect(result.ok).toBe(true);
    expect(repo.upsertWorkSite).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Taller", address: null, kind: "oficina", projectId: null, radiusM: 200 }),
      expect.anything(),
    );
    expect(recordChange).toHaveBeenCalledWith(expect.objectContaining({ field: "work_site", after: expect.any(String) }), expect.anything());
  });

  it("keeps the name, address and project of an obra", async () => {
    repo.getWorkSite.mockResolvedValue({ ...office, kind: "obra", projectId: "p1", name: "Casa Roma" });
    await saveWorkSiteAction({ id: SITE, name: "Otro nombre", address: "otra", radiusM: 300, lat: null, lng: null, active: false });
    expect(repo.upsertWorkSite).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Casa Roma", kind: "obra", projectId: "p1", radiusM: 300, active: false }),
      expect.anything(),
    );
  });

  it("answers NOT_FOUND for an unknown site and INVALID for a bad radius", async () => {
    repo.getWorkSite.mockResolvedValue(null);
    expect(await saveWorkSiteAction({ id: SITE, name: "x", address: null, radiusM: 100, lat: null, lng: null, active: true })).toMatchObject({
      ok: false,
      error: expect.stringContaining("NOT_FOUND"),
    });
    expect((await saveWorkSiteAction({ name: "x", address: null, radiusM: 1, lat: null, lng: null, active: true })).ok).toBe(false);
  });
});

describe("syncObraSitesAction", () => {
  it("does nothing while the toggle is off", async () => {
    repo.getWorkLocationSettings.mockResolvedValue({ ...DEFAULT_WORK_LOCATION_SETTINGS, useProjectAddressAsSite: false });
    expect(await syncObraSitesAction({})).toEqual({ ok: true, data: { changed: 0 } });
    expect(repo.syncObraSites).not.toHaveBeenCalled();
  });

  it("syncs and records the count when it is on", async () => {
    expect(await syncObraSitesAction({})).toEqual({ ok: true, data: { changed: 2 } });
    expect(recordChange).toHaveBeenCalledTimes(1);
  });
});

describe("defaults", () => {
  it("saves a person's defaults and records the changed fields in their history", async () => {
    const result = await saveStaffWorkDefaultsAction({ staffId: STAFF, defaultKind: "oficina", defaultSiteId: SITE, homeOfficeDaysPerWeek: 2 });
    expect(result.ok).toBe(true);
    const events = recordChange.mock.calls.map(([event]) => event as { entityId: string; field: string });
    expect(events.map((e) => e.field)).toEqual(["work_defaults.defaultKind", "work_defaults.defaultSiteId", "work_defaults.homeOfficeDaysPerWeek"]);
    expect(new Set(events.map((e) => e.entityId))).toEqual(new Set([STAFF]));
  });

  it("rejects a site for a default that is not an office, and more than 7 days", async () => {
    expect((await saveStaffWorkDefaultsAction({ staffId: STAFF, defaultKind: "home_office", defaultSiteId: SITE, homeOfficeDaysPerWeek: null })).ok).toBe(false);
    expect((await saveStaffWorkDefaultsAction({ staffId: STAFF, defaultKind: null, defaultSiteId: null, homeOfficeDaysPerWeek: 8 })).ok).toBe(false);
    expect(repo.upsertStaffWorkDefaults).not.toHaveBeenCalled();
  });

  it("rejects an obra as the default site", async () => {
    repo.getWorkSite.mockResolvedValue({ ...office, kind: "obra" });
    const result = await saveStaffWorkDefaultsAction({ staffId: STAFF, defaultKind: "oficina", defaultSiteId: SITE, homeOfficeDaysPerWeek: null });
    expect(result.ok).toBe(false);
  });

  it("applies the defaults to the people of a puesto", async () => {
    const result = await applyPositionWorkDefaultsAction({ positionId: POSITION, defaultKind: "home_office", defaultSiteId: null, homeOfficeDaysPerWeek: 1 });
    expect(result).toEqual({ ok: true, data: { count: 2 } });
    expect(repo.upsertManyStaffWorkDefaults).toHaveBeenCalledWith(["a", "b"], { defaultKind: "home_office", defaultSiteId: null, homeOfficeDaysPerWeek: 1 }, expect.anything());
  });

  it("answers NOT_FOUND for an unknown puesto", async () => {
    repo.positionExists.mockResolvedValueOnce(false);
    const result = await applyPositionWorkDefaultsAction({ positionId: POSITION, defaultKind: null, defaultSiteId: null, homeOfficeDaysPerWeek: null });
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining("NOT_FOUND") });
  });
});
