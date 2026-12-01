// @vitest-environment node
/**
 * Work location of a jornada against a real Postgres (#1193): the first
 * segment at clock-in, "Cambiar ubicación" keeping contiguous segments, the
 * one-open-segment constraint, the close at clock-out and at auto-close, the
 * policy at the start and the corrections of Mi espacio with their history.
 * Runs only when TEST_DATABASE_URL points at a migrated database. Every row a
 * test creates carries a per-run marker and is deleted afterwards.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;

// `lib/db/client` reads DATABASE_URL when it is first imported.
if (url) process.env.DATABASE_URL = url;

const run = randomUUID().slice(0, 8);

describe.skipIf(!url)("work location of a jornada (test DB)", async () => {
  const { eq, inArray } = await import("drizzle-orm");
  const { db } = await import("@/lib/db/client");
  const schema = await import("@/lib/db/schema");
  const clock = await import("@/lib/time-tracking/clock");
  const service = await import("@/lib/time-tracking/work-location-service");
  const { autoCloseOpenEntries } = await import("@/lib/time-tracking/auto-close");
  const { DEFAULT_TIME_TRACKING_SETTINGS } = await import("@/lib/time-tracking/settings");
  const { listSegments, openSegment } = await import("@/lib/repositories/time-entry-segments-repository");
  const { setAppSetting, getAppSetting } = await import("@/lib/repositories/app-settings-repository");
  const { DEFAULT_WORK_LOCATION_SETTINGS, WORK_LOCATION_SETTING_KEY } = await import(
    "@/lib/time-tracking/work-location-settings"
  );

  const settings = { ...DEFAULT_TIME_TRACKING_SETTINGS, enabled: true, autoCloseAt: "20:00", dayEnd: "18:00" };
  let me = "";
  let other = "";
  let siteId = "";
  let projectId = "";
  let previousPolicy: string | null = null;

  async function policy(patch: Partial<typeof DEFAULT_WORK_LOCATION_SETTINGS>) {
    await setAppSetting(
      WORK_LOCATION_SETTING_KEY,
      JSON.stringify({ version: 1, data: { ...DEFAULT_WORK_LOCATION_SETTINGS, ...patch } }),
    );
  }

  beforeAll(async () => {
    previousPolicy = await getAppSetting(WORK_LOCATION_SETTING_KEY);
    const rows = await db
      .insert(schema.staff)
      .values([
        { name: `Ubicacion A ${run}`, role: "Colaborador" },
        { name: `Ubicacion B ${run}`, role: "Colaborador" },
      ])
      .returning({ id: schema.staff.id });
    me = rows[0].id;
    other = rows[1].id;
    const [site] = await db
      .insert(schema.workSites)
      .values({ name: `Sede ${run}`, kind: "oficina" })
      .returning({ id: schema.workSites.id });
    siteId = site.id;
    const [project] = await db.insert(schema.projects).values({ name: `Obra ${run}` }).returning({ id: schema.projects.id });
    projectId = project.id;
  });

  afterAll(async () => {
    await setAppSetting(WORK_LOCATION_SETTING_KEY, previousPolicy);
    const ids = [me, other].filter(Boolean);
    if (ids.length === 0) return;
    const entries = await db.select({ id: schema.timeEntries.id }).from(schema.timeEntries).where(inArray(schema.timeEntries.staffId, ids));
    if (entries.length) {
      await db.delete(schema.historyEvents).where(inArray(schema.historyEvents.entityId, entries.map((entry) => entry.id)));
    }
    await db.delete(schema.timeEntries).where(inArray(schema.timeEntries.staffId, ids));
    await db.delete(schema.notifications).where(inArray(schema.notifications.staffId, ids));
    await db.delete(schema.staff).where(inArray(schema.staff.id, ids));
    if (siteId) await db.delete(schema.workSites).where(eq(schema.workSites.id, siteId));
    if (projectId) await db.delete(schema.projects).where(eq(schema.projects.id, projectId));
  });

  beforeEach(async () => {
    await db.delete(schema.timeEntries).where(inArray(schema.timeEntries.staffId, [me, other]));
    await policy({ ask: "siempre", allowChange: true });
  });

  const at = (base: Date, minutes: number) => new Date(base.getTime() + minutes * 60_000);

  async function segmentsOf(staffId: string) {
    const entries = await db.select().from(schema.timeEntries).where(eq(schema.timeEntries.staffId, staffId));
    return { entry: entries[0], segments: await listSegments(entries.map((entry) => entry.id)) };
  }

  function expectContiguous(segments: Array<{ startedAt: string; endedAt: string | null }>) {
    expect(segments.filter((segment) => segment.endedAt === null).length).toBeLessThanOrEqual(1);
    for (let i = 1; i < segments.length; i++) expect(segments[i].startedAt).toBe(segments[i - 1].endedAt);
  }

  it("starts with a location, changes it and ends: contiguous segments, none open at the end", async () => {
    const t0 = new Date();
    await clock.clockIn(db, me, "sidebar", t0, { kind: "oficina", siteId });
    let state = await segmentsOf(me);
    expect(state.entry.locationKind).toBe("oficina");
    expect(state.segments).toHaveLength(1);
    expect(state.segments[0]).toMatchObject({ startedAt: t0.toISOString(), endedAt: null, siteId, source: "sidebar" });

    await service.changeWorkLocation(db, me, { kind: "obra", projectId }, at(t0, 180), "sidebar");
    await clock.pauseWork(db, me, at(t0, 200));
    await clock.resumeWork(db, me, at(t0, 220));
    await service.changeWorkLocation(db, me, { kind: "home_office" }, at(t0, 300), "sidebar");
    state = await segmentsOf(me);
    expect(state.segments.map((segment) => segment.locationKind)).toEqual(["oficina", "obra", "home_office"]);
    expectContiguous(state.segments);
    // The entry keeps the kind of its first segment.
    expect(state.entry.locationKind).toBe("oficina");

    await clock.clockOut(db, me, at(t0, 400));
    state = await segmentsOf(me);
    expect(state.segments.every((segment) => segment.endedAt !== null)).toBe(true);
    expect(state.segments.at(-1)?.endedAt).toBe(at(t0, 400).toISOString());
    expectContiguous(state.segments);
  });

  it("refuses a second open segment for the same entry", async () => {
    await clock.clockIn(db, me, "sidebar", new Date(), { kind: "home_office" });
    const { entry } = await segmentsOf(me);
    await expect(
      openSegment({
        timeEntryId: entry.id,
        startedAt: new Date().toISOString(),
        locationKind: "obra",
        siteId: null,
        projectId: null,
        otherLabel: null,
        verification: "sin_verificar",
        source: "sidebar",
      }),
    ).rejects.toThrow();
  });

  it("records the change in the history and leaves the same place alone", async () => {
    const t0 = new Date();
    await clock.clockIn(db, me, "sidebar", t0, { kind: "oficina", siteId });
    await service.changeWorkLocation(db, me, { kind: "oficina", siteId }, at(t0, 10), "sidebar");
    expect((await segmentsOf(me)).segments).toHaveLength(1);
    await service.changeWorkLocation(db, me, { kind: "otro", otherLabel: "Visita a proveedor" }, at(t0, 20), "sidebar");
    const { entry, segments } = await segmentsOf(me);
    expect(segments).toHaveLength(2);
    const events = await db.select().from(schema.historyEvents).where(eq(schema.historyEvents.entityId, entry.id));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ entity: "time_entry", field: "location", actorId: me });
    expect(events[0].afterValue).toBe("Otro: Visita a proveedor");
  });

  it("needs an open jornada to change and honors allowChange", async () => {
    await expect(service.changeWorkLocation(db, me, { kind: "home_office" }, new Date())).rejects.toThrow(/^NOT_ON/);
    await clock.clockIn(db, me, "sidebar", new Date(), { kind: "home_office" });
    await policy({ allowChange: false });
    await expect(service.changeWorkLocation(db, me, { kind: "oficina", siteId }, new Date())).rejects.toThrow(/^LOCATION_CHANGE_DISABLED/);
  });

  it("gives a jornada started without a location its first segment on the first change", async () => {
    const t0 = new Date();
    await clock.clockIn(db, me, "sidebar", t0);
    expect((await segmentsOf(me)).segments).toHaveLength(0);
    await service.changeWorkLocation(db, me, { kind: "home_office" }, at(t0, 30), "sidebar");
    const { entry, segments } = await segmentsOf(me);
    expect(segments).toHaveLength(1);
    expect(segments[0].startedAt).toBe(at(t0, 30).toISOString());
    expect(entry.locationKind).toBe("home_office");
  });

  it("requires the location at the start when the policy says siempre, and never when it says nunca", async () => {
    await expect(service.resolveStartChoice(null, me)).rejects.toThrow(/^LOCATION_REQUIRED/);
    expect(await service.resolveStartChoice({ kind: "home_office" }, me)).toMatchObject({ kind: "home_office" });
    await policy({ ask: "nunca" });
    expect(await service.resolveStartChoice(null, me)).toBeNull();
  });

  it("never stores a verification result while the browser check is off", async () => {
    const choice = await service.resolveStartChoice({ kind: "oficina", siteId, verification: "dentro" }, me);
    expect(choice?.verification).toBe("sin_verificar");
    await policy({ verify: { enabled: true, requireForOficinaObra: false } });
    expect((await service.resolveStartChoice({ kind: "oficina", siteId, verification: "dentro" }, me))?.verification).toBe("dentro");
    expect((await service.resolveStartChoice({ kind: "home_office", verification: "dentro" }, me))?.verification).toBe("sin_verificar");
  });

  it("rejects a site or project that does not exist", async () => {
    await expect(service.resolveStartChoice({ kind: "oficina", siteId: randomUUID() }, me)).rejects.toThrow(/^INVALID/);
    await expect(service.resolveStartChoice({ kind: "obra", projectId: randomUUID() }, me)).rejects.toThrow(/^INVALID/);
  });

  it("closes the open segment when the cron auto-closes a forgotten jornada", async () => {
    const yesterday = new Date(Date.now() - 36 * 3_600_000);
    await clock.clockIn(db, me, "sidebar", yesterday, { kind: "oficina", siteId });
    const closedCount = await autoCloseOpenEntries(db, settings, new Date());
    expect(closedCount).toBeGreaterThanOrEqual(1);
    const { entry, segments } = await segmentsOf(me);
    expect(entry.endedAt).not.toBeNull();
    expect(segments[0].endedAt).toBe(entry.endedAt?.toISOString());
  });

  it("shows only the caller's own segments for a day", async () => {
    const t0 = new Date();
    await clock.clockIn(db, me, "sidebar", t0, { kind: "home_office" });
    await clock.clockIn(db, other, "sidebar", t0, { kind: "oficina", siteId });
    const date = (await segmentsOf(me)).entry.workDate;
    const mine = await service.mySegments(me, date);
    expect(mine.entries).toHaveLength(1);
    expect(mine.entries[0].segments.map((segment) => segment.locationKind)).toEqual(["home_office"]);
  });

  it("corrects an own segment with a history row and refuses someone else's", async () => {
    const t0 = new Date();
    await clock.clockIn(db, me, "sidebar", t0, { kind: "home_office" });
    const { entry, segments } = await segmentsOf(me);
    const fixed = await service.correctSegment(db, me, segments[0].id, { kind: "obra", projectId });
    expect(fixed).toMatchObject({ locationKind: "obra", projectId, projectName: `Obra ${run}`, verification: "sin_verificar" });
    const after = await segmentsOf(me);
    expect(after.entry.locationKind).toBe("obra");
    const events = await db.select().from(schema.historyEvents).where(eq(schema.historyEvents.entityId, entry.id));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ entity: "time_entry", field: "location", beforeValue: "Home office", afterValue: `Obra · Obra ${run}` });
    await expect(service.correctSegment(db, other, segments[0].id, { kind: "home_office" })).rejects.toThrow(/^FORBIDDEN/);
    await expect(service.correctSegment(db, me, randomUUID(), { kind: "home_office" })).rejects.toThrow(/^NOT_FOUND/);
  });
});
