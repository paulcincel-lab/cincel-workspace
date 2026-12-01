// @vitest-environment node
/**
 * Proyectos v2 contracts (#1197): the flags stay off, every stub answers
 * `NOT_IMPLEMENTED` or an empty default, the capability defaults and the
 * three tokens exist for every theme.
 */
import { describe, expect, it } from "vitest";

import type { AuthenticatedUser, TeamMember } from "@/lib/auth/auth-service";
import { canManageProspects } from "@/lib/auth/permissions";
import { PERMISSIONS_MODULES_REGISTRY } from "@/lib/auth/permissionsRegistry";
import { SYSTEM_ACCESS_ROLES, type SystemAccessRole } from "@/lib/data/roles";
import {
  loadPortfolioTrend,
  loadProspectos,
  loadProyectoFotos,
  loadProyectosCounts,
  loadTerminados,
} from "@/lib/loaders/proyectos-v2";
import * as flags from "@/lib/proyectos-v2/flags";
import { SOPORTE_GITHUB_ENABLED } from "@/lib/soporte/flags";
import { THEME_IDS, THEME_PRESETS } from "@/lib/ui/themes";
import { PROSPECT_STAGE_LABEL, PROJECT_KIND_LABEL, PROJECT_SCOPE_LABEL } from "@/lib/types/proyectos-v2";
import { ProspectDraftSchema } from "@/lib/validation/proyectos-v2";

function userWith(role: SystemAccessRole): AuthenticatedUser {
  const member = {
    id: "00000000-0000-0000-0000-000000001197",
    name: "Prueba",
    role: "Colaborador",
    area: "General",
    capacity: 8,
    availability: "Disponible",
    active: true,
  } as unknown as TeamMember;
  return { member, email: "prueba@example.test", access: role };
}

const NOT_IMPLEMENTED = { ok: false, error: "NOT_IMPLEMENTED" };

describe("flags", () => {
  it("keeps the five flags off", () => {
    expect({ ...flags }).toEqual({
      PROYECTOS_SECCIONES_ENABLED: false,
      PROSPECTOS_ENABLED: false,
      RESUMEN_V2_ENABLED: false,
      NUEVO_PROYECTO_V2_ENABLED: false,
      TOPBAR_ENABLED: false,
    });
  });

  it("keeps SOPORTE_GITHUB_ENABLED off", () => {
    expect(SOPORTE_GITHUB_ENABLED).toBe(false);
  });
});

describe("canManageProspects", () => {
  it("is on for Administrador and Dirección only by default", () => {
    const on = SYSTEM_ACCESS_ROLES.filter((role) => canManageProspects(userWith(role)));
    expect(on).toEqual(["Administrador", "Dirección"]);
    expect(canManageProspects(null)).toBe(false);
  });

  it("is registered in the permissions matrix", () => {
    const prospectsModule = PERMISSIONS_MODULES_REGISTRY.find((m) => m.id === "prospects");
    expect(prospectsModule?.actions.map((a) => a.id)).toEqual(["canManageProspects"]);
  });
});

describe("tokens", () => {
  it("defines secondary-border, primary-tint and primary-border for every theme in light and dark", () => {
    for (const id of THEME_IDS) {
      for (const name of ["secondary-border", "primary-tint", "primary-border"] as const) {
        const token = THEME_PRESETS[id].tokens[name];
        expect(token.light, `${id} ${name}`).toMatch(/^#[0-9a-f]{6}$/);
        expect(token.dark, `${id} ${name}`).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
    expect(THEME_PRESETS.azul.tokens["secondary-border"].light).toBe("#bfdbfe");
    expect(THEME_PRESETS.azul.tokens["primary-tint"].light).toBe("#eff6ff");
    expect(THEME_PRESETS.azul.tokens["primary-border"].light).toBe("#93c5fd");
  });
});

describe("labels and inputs", () => {
  it("has a Spanish label for every value", () => {
    expect(Object.keys(PROSPECT_STAGE_LABEL)).toHaveLength(3);
    expect(Object.keys(PROJECT_KIND_LABEL)).toHaveLength(4);
    expect(Object.keys(PROJECT_SCOPE_LABEL)).toHaveLength(4);
  });

  it("parses a prospect draft with only a name", () => {
    expect(ProspectDraftSchema.safeParse({ name: "Casa Lomas" }).success).toBe(true);
    expect(ProspectDraftSchema.safeParse({ name: "" }).success).toBe(false);
    expect(ProspectDraftSchema.safeParse({ name: "x", nextStepNote: "y".repeat(141) }).success).toBe(false);
  });
});

describe("loader stubs", () => {
  const user = userWith("Administrador");

  it("return safe empty defaults", async () => {
    expect(await loadProyectosCounts(user)).toEqual({ prospectos: 0, en_proceso: 0, terminados: 0 });
    expect((await loadPortfolioTrend(user)).points).toEqual([]);
    const prospectos = await loadProspectos(user, { q: "", stage: null });
    expect(prospectos.rows).toEqual([]);
    expect(prospectos.kpis.count).toBe(0);
    expect(await loadTerminados(user, { q: "", responsable: null, incluirCancelados: false })).toEqual({ rows: [] });
    expect(await loadProyectoFotos(user, { id: "p1" })).toEqual({ photos: [], coverDriveFileId: null });
  });
});

describe("action stubs", () => {
  const id = "00000000-0000-0000-0000-000000000001";

  it("answer NOT_IMPLEMENTED", async () => {
    const prospects = await import("@/lib/actions/prospects-actions");
    expect(await prospects.createProspectAction({ name: "Casa" })).toEqual(NOT_IMPLEMENTED);
    expect(await prospects.updateProspectAction({ id, patch: {} })).toEqual(NOT_IMPLEMENTED);
    expect(await prospects.deleteProspectAction({ id })).toEqual(NOT_IMPLEMENTED);
    expect(await prospects.restoreProspectAction({ id })).toEqual(NOT_IMPLEMENTED);
    expect(await prospects.promoteProspectAction({ id })).toEqual(NOT_IMPLEMENTED);
    const photos = await import("@/lib/actions/project-photos-actions");
    expect(await photos.uploadObraPhotoAction(new FormData())).toEqual(NOT_IMPLEMENTED);
  });

  it("answer NOT_IMPLEMENTED for the project writes", { timeout: 120_000 }, async () => {
    const projects = await import("@/lib/actions/projects-actions");
    expect(await projects.setProjectStatusAction({ id, change: "pausar" })).toEqual(NOT_IMPLEMENTED);
    expect(await projects.setProjectCoverAction({ id, driveFileId: null })).toEqual(NOT_IMPLEMENTED);
    expect(await projects.updateProjectInfoAction({ id, patch: {} })).toEqual(NOT_IMPLEMENTED);
  });
});
