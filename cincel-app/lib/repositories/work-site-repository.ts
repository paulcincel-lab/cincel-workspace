/**
 * Sites, defaults and the policy of Ubicación de la jornada (#1193):
 * `work_sites`, `staff_work_defaults`, `app_settings('work_location')`, the
 * people and puestos of the defaults table and the obras taken from Proyectos.
 * Authorization is checked by the actions. A person's coordinates are never
 * stored here: only the sites' own.
 */
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { appSettings, positions, projects, staff, staffPositions, staffWorkDefaults, workSites } from "@/lib/db/schema";
import type { OwnerDb } from "@/lib/repositories/owner-scoped";
import {
  DEFAULT_WORK_LOCATION_SETTINGS,
  StoredWorkLocationSettingsSchema,
  WORK_LOCATION_SETTING_KEY,
  type WorkLocationSettings,
} from "@/lib/time-tracking/work-location-settings";
import type { StaffWorkDefaults, WorkSite } from "@/lib/types/work-location";
import type { UbicacionesPerson, UbicacionesPosition } from "@/lib/types/ajustes-ubicaciones";

type SiteRow = typeof workSites.$inferSelect;
type DefaultsRow = typeof staffWorkDefaults.$inferSelect;

const toSite = (row: SiteRow): WorkSite => ({
  id: row.id,
  name: row.name,
  address: row.address,
  kind: row.kind,
  projectId: row.projectId,
  radiusM: row.radiusM,
  lat: row.lat,
  lng: row.lng,
  active: row.active,
});

const toDefaults = (row: DefaultsRow): StaffWorkDefaults => ({
  staffId: row.staffId,
  defaultKind: row.defaultKind,
  defaultSiteId: row.defaultSiteId,
  homeOfficeDaysPerWeek: row.homeOfficeDaysPerWeek,
});

/** Sites by kind (oficinas first) and name; `activeOnly` hides the inactive ones. */
export async function listWorkSites(options: { activeOnly?: boolean } = {}, executor: OwnerDb = db): Promise<WorkSite[]> {
  const rows = await executor
    .select()
    .from(workSites)
    .where(options.activeOnly ? eq(workSites.active, true) : undefined)
    .orderBy(sql`${workSites.kind} = 'obra'`, asc(workSites.name));
  return rows.map(toSite);
}

export async function getWorkSite(id: string, executor: OwnerDb = db): Promise<WorkSite | null> {
  const [row] = await executor.select().from(workSites).where(eq(workSites.id, id));
  return row ? toSite(row) : null;
}

/** Creates a site, or updates the one with `id`. */
export async function upsertWorkSite(
  input: Omit<WorkSite, "id"> & { id?: string },
  executor: OwnerDb = db,
): Promise<WorkSite> {
  const values = {
    name: input.name,
    address: input.address,
    kind: input.kind,
    projectId: input.projectId,
    radiusM: input.radiusM,
    lat: input.lat,
    lng: input.lng,
    active: input.active,
  };
  if (input.id) {
    const [row] = await executor
      .update(workSites)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(workSites.id, input.id))
      .returning();
    if (!row) throw new Error("NOT_FOUND: work_site");
    return toSite(row);
  }
  const [row] = await executor.insert(workSites).values(values).returning();
  return toSite(row);
}

export async function getStaffWorkDefaults(staffId: string, executor: OwnerDb = db): Promise<StaffWorkDefaults | null> {
  const [row] = await executor.select().from(staffWorkDefaults).where(eq(staffWorkDefaults.staffId, staffId));
  return row ? toDefaults(row) : null;
}

export async function listStaffWorkDefaults(executor: OwnerDb = db): Promise<StaffWorkDefaults[]> {
  return (await executor.select().from(staffWorkDefaults)).map(toDefaults);
}

export async function upsertStaffWorkDefaults(input: StaffWorkDefaults, executor: OwnerDb = db): Promise<StaffWorkDefaults> {
  const values = {
    defaultKind: input.defaultKind,
    defaultSiteId: input.defaultSiteId,
    homeOfficeDaysPerWeek: input.homeOfficeDaysPerWeek,
  };
  const [row] = await executor
    .insert(staffWorkDefaults)
    .values({ staffId: input.staffId, ...values })
    .onConflictDoUpdate({ target: staffWorkDefaults.staffId, set: { ...values, updatedAt: new Date() } })
    .returning();
  return toDefaults(row);
}

/** The same defaults for every given person, in one statement. */
export async function upsertManyStaffWorkDefaults(
  staffIds: string[],
  defaults: Omit<StaffWorkDefaults, "staffId">,
  executor: OwnerDb = db,
): Promise<void> {
  if (staffIds.length === 0) return;
  await executor
    .insert(staffWorkDefaults)
    .values(staffIds.map((staffId) => ({ staffId, ...defaults })))
    .onConflictDoUpdate({
      target: staffWorkDefaults.staffId,
      set: {
        defaultKind: sql`excluded.default_kind`,
        defaultSiteId: sql`excluded.default_site_id`,
        homeOfficeDaysPerWeek: sql`excluded.home_office_days_per_week`,
        updatedAt: new Date(),
      },
    });
}

/** The stored policy, or the default (nothing asked, nothing verified) when missing or unreadable. */
export async function getWorkLocationSettings(executor: OwnerDb = db): Promise<WorkLocationSettings> {
  const [row] = await executor
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, WORK_LOCATION_SETTING_KEY));
  if (!row) return DEFAULT_WORK_LOCATION_SETTINGS;
  try {
    const parsed = StoredWorkLocationSettingsSchema.safeParse(JSON.parse(row.value));
    return parsed.success ? parsed.data.data : DEFAULT_WORK_LOCATION_SETTINGS;
  } catch {
    return DEFAULT_WORK_LOCATION_SETTINGS;
  }
}

export async function saveWorkLocationSettings(settings: WorkLocationSettings, executor: OwnerDb = db): Promise<void> {
  const value = JSON.stringify({ version: 1, data: settings });
  await executor
    .insert(appSettings)
    .values({ key: WORK_LOCATION_SETTING_KEY, value })
    .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date() } });
}

/** "Calle, Ciudad, Estado" of a project; null when it has no address. */
export function projectAddressLine(parts: { street: string | null; city: string | null; state: string | null }): string | null {
  const line = [parts.street, parts.city, parts.state]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join(", ");
  return line || null;
}

/**
 * Makes the obra sites follow Proyectos: with `enabled`, every live project
 * with an address has one `obra` site (name and address kept in sync, radius
 * and coordinates left alone); without it, the obra sites turn inactive.
 * Returns how many sites were created or changed.
 */
export async function syncObraSites(enabled: boolean, executor: OwnerDb = db): Promise<number> {
  if (!enabled) {
    const off = await executor
      .update(workSites)
      .set({ active: false, updatedAt: new Date() })
      .where(and(eq(workSites.kind, "obra"), eq(workSites.active, true)))
      .returning({ id: workSites.id });
    return off.length;
  }
  const withAddress = await executor
    .select({
      id: projects.id,
      name: projects.name,
      street: projects.addressStreet,
      city: projects.addressCity,
      state: projects.addressState,
    })
    .from(projects)
    .where(
      and(
        isNull(projects.deletedAt),
        sql`(coalesce(trim(${projects.addressStreet}), '') <> '' or coalesce(trim(${projects.addressCity}), '') <> '')`,
      ),
    );
  const existing = new Map(
    (await executor.select().from(workSites).where(isNotNull(workSites.projectId))).map((row) => [row.projectId, row]),
  );
  let changed = 0;
  for (const project of withAddress) {
    const address = projectAddressLine(project);
    const site = existing.get(project.id);
    if (!site) {
      await executor
        .insert(workSites)
        .values({ name: project.name, address, kind: "obra", projectId: project.id, active: true });
      changed += 1;
    } else if (site.name !== project.name || site.address !== address || !site.active) {
      await executor
        .update(workSites)
        .set({ name: project.name, address, active: true, updatedAt: new Date() })
        .where(eq(workSites.id, site.id));
      changed += 1;
    }
  }
  return changed;
}

/** Active staff with their puestos and saved defaults, by name. */
export async function listUbicacionesPeople(executor: OwnerDb = db): Promise<UbicacionesPerson[]> {
  const people = await executor
    .select({ id: staff.id, name: staff.name, lastName: staff.lastName })
    .from(staff)
    .where(and(eq(staff.active, true), isNull(staff.deletedAt)))
    .orderBy(asc(staff.name), asc(staff.lastName));
  if (people.length === 0) return [];
  const ids = people.map((p) => p.id);
  const [links, defaults] = await Promise.all([
    executor
      .select({ staffId: staffPositions.staffId, positionId: staffPositions.positionId })
      .from(staffPositions)
      .where(inArray(staffPositions.staffId, ids)),
    executor.select().from(staffWorkDefaults).where(inArray(staffWorkDefaults.staffId, ids)),
  ]);
  const byStaffPositions = new Map<string, string[]>();
  for (const link of links) byStaffPositions.set(link.staffId, [...(byStaffPositions.get(link.staffId) ?? []), link.positionId]);
  const byStaffDefaults = new Map(defaults.map((row) => [row.staffId, toDefaults(row)]));
  return people.map((person) => ({
    staffId: person.id,
    name: [person.name, person.lastName].filter(Boolean).join(" "),
    positionIds: byStaffPositions.get(person.id) ?? [],
    defaults: byStaffDefaults.get(person.id) ?? null,
  }));
}

/** Live puestos by name. */
export async function listUbicacionesPositions(executor: OwnerDb = db): Promise<UbicacionesPosition[]> {
  return executor
    .select({ id: positions.id, name: positions.name })
    .from(positions)
    .where(and(isNull(positions.deletedAt), eq(positions.active, true)))
    .orderBy(asc(positions.sortOrder), asc(positions.name));
}

/** Active staff ids of one puesto. */
export async function listStaffIdsOfPosition(positionId: string, executor: OwnerDb = db): Promise<string[]> {
  const rows = await executor
    .select({ id: staff.id })
    .from(staffPositions)
    .innerJoin(staff, eq(staff.id, staffPositions.staffId))
    .where(and(eq(staffPositions.positionId, positionId), eq(staff.active, true), isNull(staff.deletedAt)));
  return rows.map((row) => row.id);
}

export async function positionExists(id: string, executor: OwnerDb = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: positions.id })
    .from(positions)
    .where(and(eq(positions.id, id), isNull(positions.deletedAt)));
  return Boolean(row);
}

export async function staffExists(id: string, executor: OwnerDb = db): Promise<boolean> {
  const [row] = await executor
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.id, id), isNull(staff.deletedAt)));
  return Boolean(row);
}
