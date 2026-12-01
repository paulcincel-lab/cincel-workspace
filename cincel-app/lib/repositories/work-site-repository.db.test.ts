// @vitest-environment node
/**
 * Sites, defaults, policy and obra sync of Ubicación de la jornada (#1193)
 * against a real Postgres. Runs only when TEST_DATABASE_URL points at a
 * migrated database.
 */
import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

const tag = randomUUID().slice(0, 8);

describe.skipIf(!url)("work site repository (test DB)", async () => {
  const { db } = await import("@/lib/db/client");
  const { projects, staff, workSites } = await import("@/lib/db/schema");
  const { eq, inArray } = await import("drizzle-orm");
  const repo = await import("./work-site-repository");
  const created = { sites: [] as string[], staff: [] as string[], projects: [] as string[] };

  afterAll(async () => {
    if (created.staff.length) await db.delete(staff).where(inArray(staff.id, created.staff));
    if (created.projects.length) await db.delete(projects).where(inArray(projects.id, created.projects));
    if (created.sites.length) await db.delete(workSites).where(inArray(workSites.id, created.sites));
  });

  it("creates, edits and lists sites", async () => {
    const site = await repo.upsertWorkSite({ name: `Estudio ${tag}`, address: null, kind: "oficina", projectId: null, radiusM: 150, lat: 19.4326, lng: -99.1332, active: true });
    created.sites.push(site.id);
    expect(site).toMatchObject({ kind: "oficina", radiusM: 150, lat: 19.4326, lng: -99.1332 });
    const edited = await repo.upsertWorkSite({ ...site, radiusM: 300, active: false });
    expect(edited).toMatchObject({ id: site.id, radiusM: 300, active: false });
    expect((await repo.listWorkSites({ activeOnly: true })).some((s) => s.id === site.id)).toBe(false);
    expect((await repo.listWorkSites()).some((s) => s.id === site.id)).toBe(true);
  });

  it("keeps one defaults row per person and bulk-updates a list", async () => {
    const [a, b] = await db
      .insert(staff)
      .values([{ name: `Ana ${tag}` }, { name: `Beto ${tag}` }])
      .returning({ id: staff.id });
    created.staff.push(a.id, b.id);
    await repo.upsertStaffWorkDefaults({ staffId: a.id, defaultKind: "home_office", defaultSiteId: null, homeOfficeDaysPerWeek: 2 });
    await repo.upsertStaffWorkDefaults({ staffId: a.id, defaultKind: "oficina", defaultSiteId: null, homeOfficeDaysPerWeek: 1 });
    expect(await repo.getStaffWorkDefaults(a.id)).toMatchObject({ defaultKind: "oficina", homeOfficeDaysPerWeek: 1 });
    await repo.upsertManyStaffWorkDefaults([a.id, b.id], { defaultKind: "otro", defaultSiteId: null, homeOfficeDaysPerWeek: null });
    expect((await repo.getStaffWorkDefaults(b.id))?.defaultKind).toBe("otro");
    expect((await repo.getStaffWorkDefaults(a.id))?.defaultKind).toBe("otro");
  });

  it("makes one obra site per project with an address, and turns them off with the toggle", async () => {
    const [withAddress, without] = await db
      .insert(projects)
      .values([
        { name: `Casa ${tag}`, addressStreet: "Calle 5", addressCity: "CDMX" },
        { name: `Sin dirección ${tag}` },
      ])
      .returning({ id: projects.id });
    created.projects.push(withAddress.id, without.id);
    await repo.syncObraSites(true);
    const obras = (await repo.listWorkSites()).filter((s) => s.projectId === withAddress.id || s.projectId === without.id);
    expect(obras).toHaveLength(1);
    expect(obras[0]).toMatchObject({ kind: "obra", name: `Casa ${tag}`, address: "Calle 5, CDMX", active: true });
    expect(await repo.syncObraSites(true)).toBe(0);
    await repo.syncObraSites(false);
    const [off] = await db.select().from(workSites).where(eq(workSites.projectId, withAddress.id));
    expect(off.active).toBe(false);
  });

  it("falls back to the default policy and round-trips a saved one", async () => {
    const saved = await repo.getWorkLocationSettings();
    const next = { ...saved, ask: "siempre" as const };
    await repo.saveWorkLocationSettings(next);
    expect(await repo.getWorkLocationSettings()).toEqual(next);
    await repo.saveWorkLocationSettings(saved);
  });
});
