"use server";

import { toActionResult } from "@/lib/actions/action-result";
import { canManageTimeTracking } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { recordChange } from "@/lib/repositories/history-repository";
import * as siteRepository from "@/lib/repositories/work-site-repository";
import {
  ApplyPositionWorkDefaultsSchema,
  SaveStaffWorkDefaultsSchema,
  SaveWorkLocationSettingsSchema,
  SaveWorkSiteSchema,
} from "@/lib/time-tracking/work-location-inputs";
import type { WorkLocationSettings } from "@/lib/time-tracking/work-location-settings";
import type { ActionResult } from "@/lib/types/schedule";
import type { StaffWorkDefaults, WorkSite } from "@/lib/types/work-location";
import { UuidSchema, parseInput } from "@/lib/validation/redesign";

/**
 * Ajustes › Administración › Ubicaciones (#1193): the policy, the sites, the
 * obras taken from Proyectos and the defaults per person and puesto. Every
 * action re-checks `canManageTimeTracking` (Administrador); the writes return
 * `ActionResult` and record each change in `history_events` (entity `staff`:
 * the person for their defaults, the actor for company-wide settings).
 */

async function requireManager() {
  const user = await requireCapabilityUser();
  if (!canManageTimeTracking(user)) throw new Error("FORBIDDEN: work location settings");
  return user;
}

/** Errors: `FORBIDDEN`, `INVALID`. */
export async function saveWorkLocationSettingsAction(
  ...args: Parameters<typeof saveWorkLocationSettingsActionImpl>
): Promise<ActionResult<WorkLocationSettings>> {
  return toActionResult(() => saveWorkLocationSettingsActionImpl(...args));
}

async function saveWorkLocationSettingsActionImpl(input: WorkLocationSettings): Promise<WorkLocationSettings> {
  const user = await requireManager();
  const next = parseInput(SaveWorkLocationSettingsSchema, input);
  await db.transaction(async (tx) => {
    const before = await siteRepository.getWorkLocationSettings(tx);
    await siteRepository.saveWorkLocationSettings(next, tx);
    // The obras follow the toggle: created from Proyectos when it turns on, inactive when it turns off.
    if (next.useProjectAddressAsSite || before.useProjectAddressAsSite) {
      await siteRepository.syncObraSites(next.useProjectAddressAsSite, tx);
    }
    const fields: Array<[string, unknown, unknown]> = [
      ["ask", before.ask, next.ask],
      ["allow_change", before.allowChange, next.allowChange],
      ["verify_enabled", before.verify.enabled, next.verify.enabled],
      ["verify_required", before.verify.requireForOficinaObra, next.verify.requireForOficinaObra],
      ["visibility", before.visibility, next.visibility],
      ["use_project_address_as_site", before.useProjectAddressAsSite, next.useProjectAddressAsSite],
    ];
    for (const [field, was, now] of fields) {
      if (was === now) continue;
      await recordChange(
        { entity: "staff", entityId: user.member.id, actorId: user.member.id, field: `work_location.${field}`, before: was, after: now },
        tx,
      );
    }
  });
  return next;
}

/**
 * An office (create or edit), or the radius, coordinates and active flag of an
 * obra (its name and address follow the project). Errors: `FORBIDDEN`,
 * `INVALID`, `NOT_FOUND`.
 */
export async function saveWorkSiteAction(
  ...args: Parameters<typeof saveWorkSiteActionImpl>
): Promise<ActionResult<WorkSite>> {
  return toActionResult(() => saveWorkSiteActionImpl(...args));
}

async function saveWorkSiteActionImpl(input: {
  id?: string;
  name: string;
  address: string | null;
  radiusM: number;
  lat: number | null;
  lng: number | null;
  active: boolean;
}): Promise<WorkSite> {
  const user = await requireManager();
  const parsed = parseInput(SaveWorkSiteSchema, input);
  return db.transaction(async (tx) => {
    const before = parsed.id ? await siteRepository.getWorkSite(parsed.id, tx) : null;
    if (parsed.id && !before) throw new Error("NOT_FOUND: work_site");
    // An obra keeps the name and address of its project.
    const site = await siteRepository.upsertWorkSite(
      before?.kind === "obra"
        ? { ...before, radiusM: parsed.radiusM, lat: parsed.lat, lng: parsed.lng, active: parsed.active }
        : {
            id: parsed.id,
            name: parsed.name,
            address: parsed.address,
            kind: "oficina",
            projectId: null,
            radiusM: parsed.radiusM,
            lat: parsed.lat,
            lng: parsed.lng,
            active: parsed.active,
          },
      tx,
    );
    const fields = ["name", "address", "radiusM", "lat", "lng", "active"] as const;
    if (!before) {
      await recordChange(
        { entity: "staff", entityId: user.member.id, actorId: user.member.id, field: "work_site", before: null, after: site.name },
        tx,
      );
    } else {
      for (const field of fields) {
        if (before[field] === site[field]) continue;
        await recordChange(
          { entity: "staff", entityId: user.member.id, actorId: user.member.id, field: `work_site.${before.name}.${field}`, before: before[field], after: site[field] },
          tx,
        );
      }
    }
    return site;
  });
}

/** "Actualizar obras": creates or refreshes one obra site per project with an address. Returns how many changed. Errors: `FORBIDDEN`. */
export async function syncObraSitesAction(
  ...args: Parameters<typeof syncObraSitesActionImpl>
): Promise<ActionResult<{ changed: number }>> {
  return toActionResult(() => syncObraSitesActionImpl(...args));
}

async function syncObraSitesActionImpl(input: Record<string, never> = {}): Promise<{ changed: number }> {
  void input;
  const user = await requireManager();
  return db.transaction(async (tx) => {
    const settings = await siteRepository.getWorkLocationSettings(tx);
    if (!settings.useProjectAddressAsSite) return { changed: 0 };
    const changed = await siteRepository.syncObraSites(true, tx);
    if (changed > 0) {
      await recordChange(
        { entity: "staff", entityId: user.member.id, actorId: user.member.id, field: "work_sites.obras", before: null, after: `${changed}` },
        tx,
      );
    }
    return { changed };
  });
}

type DefaultsInput = Omit<StaffWorkDefaults, "staffId">;

/** A site only makes sense for an office default. */
async function checkDefaults(input: DefaultsInput, tx: Parameters<typeof siteRepository.getWorkSite>[1]): Promise<DefaultsInput> {
  if (input.defaultKind !== "oficina" && input.defaultSiteId) throw new Error("INVALID: defaultSiteId");
  if (input.defaultSiteId) {
    const site = await siteRepository.getWorkSite(input.defaultSiteId, tx);
    if (!site || site.kind !== "oficina") throw new Error("INVALID: defaultSiteId");
  }
  return input;
}

/** One person's default location and home office days. Errors: `FORBIDDEN`, `INVALID`, `NOT_FOUND`. */
export async function saveStaffWorkDefaultsAction(
  ...args: Parameters<typeof saveStaffWorkDefaultsActionImpl>
): Promise<ActionResult<StaffWorkDefaults>> {
  return toActionResult(() => saveStaffWorkDefaultsActionImpl(...args));
}

async function saveStaffWorkDefaultsActionImpl(input: StaffWorkDefaults): Promise<StaffWorkDefaults> {
  const user = await requireManager();
  const { staffId, ...rest } = parseInput(SaveStaffWorkDefaultsSchema, input);
  return db.transaction(async (tx) => {
    if (!(await siteRepository.staffExists(staffId, tx))) throw new Error("NOT_FOUND: staff");
    const defaults = await checkDefaults(rest, tx);
    const before = await siteRepository.getStaffWorkDefaults(staffId, tx);
    const saved = await siteRepository.upsertStaffWorkDefaults({ staffId, ...defaults }, tx);
    for (const field of ["defaultKind", "defaultSiteId", "homeOfficeDaysPerWeek"] as const) {
      const was = before?.[field] ?? null;
      if (was === saved[field]) continue;
      await recordChange(
        { entity: "staff", entityId: staffId, actorId: user.member.id, field: `work_defaults.${field}`, before: was, after: saved[field] },
        tx,
      );
    }
    return saved;
  });
}

/** The same defaults for every active person of a puesto. Returns how many people changed. Errors: `FORBIDDEN`, `INVALID`, `NOT_FOUND`. */
export async function applyPositionWorkDefaultsAction(
  ...args: Parameters<typeof applyPositionWorkDefaultsActionImpl>
): Promise<ActionResult<{ count: number }>> {
  return toActionResult(() => applyPositionWorkDefaultsActionImpl(...args));
}

async function applyPositionWorkDefaultsActionImpl(input: DefaultsInput & { positionId: string }): Promise<{ count: number }> {
  const user = await requireManager();
  const { positionId, ...rest } = parseInput(ApplyPositionWorkDefaultsSchema, input);
  return db.transaction(async (tx) => {
    if (!(await siteRepository.positionExists(UuidSchema.parse(positionId), tx))) throw new Error("NOT_FOUND: position");
    const defaults = await checkDefaults(rest, tx);
    const staffIds = await siteRepository.listStaffIdsOfPosition(positionId, tx);
    await siteRepository.upsertManyStaffWorkDefaults(staffIds, defaults, tx);
    if (staffIds.length > 0) {
      await recordChange(
        {
          entity: "staff",
          entityId: user.member.id,
          actorId: user.member.id,
          field: "work_defaults.position",
          before: null,
          after: `${positionId}: ${defaults.defaultKind ?? "-"} / ${defaults.homeOfficeDaysPerWeek ?? "-"} (${staffIds.length})`,
        },
        tx,
      );
    }
    return { count: staffIds.length };
  });
}
