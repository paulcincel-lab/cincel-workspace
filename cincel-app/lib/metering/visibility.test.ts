// @vitest-environment node
/**
 * `canSeeOwnUsage` (#1190): the resolver matrix of mode x role x override,
 * shared by the menu item, the page guard and the action.
 */
import { describe, expect, it } from "vitest";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { OFFICIAL_CINCEL_ROLES } from "@/lib/data/roles";
import { DEFAULT_USAGE_VISIBILITY } from "@/lib/metering/schemas";
import type { UsageVisibilityMode, UsageVisibilityOverride, UsageVisibilityPolicy } from "@/lib/metering/types";
import { canSeeOwnUsage, canSeeOwnUsageForRole } from "@/lib/metering/visibility";

const user = (access: string) => ({ access, member: { id: "s1" } }) as unknown as AuthenticatedUser;
const policy = (mode: UsageVisibilityMode, roles: string[] = ["Administrador"]): UsageVisibilityPolicy => ({
  ...DEFAULT_USAGE_VISIBILITY,
  mode,
  roles,
});

const OVERRIDES: UsageVisibilityOverride[] = ["hereda", "siempre", "nunca"];

describe("canSeeOwnUsage", () => {
  it("the default (Nadie) shows usage to nobody but administrators", () => {
    for (const role of OFFICIAL_CINCEL_ROLES) {
      expect(canSeeOwnUsage(user(role), DEFAULT_USAGE_VISIBILITY, "hereda")).toBe(role === "Administrador");
    }
  });

  it("is false without a user", () => {
    expect(canSeeOwnUsage(null, policy("todo_el_equipo"), "siempre")).toBe(false);
  });

  it("Administrador always can, under every mode and override", () => {
    for (const mode of ["nadie", "todo_el_equipo", "por_rol", "por_persona"] as const) {
      for (const override of OVERRIDES) expect(canSeeOwnUsage(user("Administrador"), policy(mode), override)).toBe(true);
    }
  });

  it("Todo el equipo admits everyone who inherits", () => {
    for (const role of OFFICIAL_CINCEL_ROLES) expect(canSeeOwnUsage(user(role), policy("todo_el_equipo"), "hereda")).toBe(true);
  });

  it("Por rol admits only the checked roles", () => {
    const p = policy("por_rol", ["Administrador", "Arquitecto Senior"]);
    expect(canSeeOwnUsage(user("Arquitecto Senior"), p, "hereda")).toBe(true);
    expect(canSeeOwnUsage(user("Arquitecto Junior"), p, "hereda")).toBe(false);
    expect(canSeeOwnUsage(user("Colaborador"), p, "hereda")).toBe(false);
  });

  it("Por persona admits only the people marked Siempre", () => {
    const p = policy("por_persona");
    expect(canSeeOwnUsage(user("Colaborador"), p, "hereda")).toBe(false);
    expect(canSeeOwnUsage(user("Colaborador"), p, "siempre")).toBe(true);
  });

  it("Nunca overrides the role and Todo el equipo", () => {
    expect(canSeeOwnUsage(user("Arquitecto Senior"), policy("por_rol", ["Arquitecto Senior"]), "nunca")).toBe(false);
    expect(canSeeOwnUsage(user("Colaborador"), policy("todo_el_equipo"), "nunca")).toBe(false);
  });

  it("Siempre overrides Nadie and a role that is off", () => {
    expect(canSeeOwnUsage(user("Colaborador"), policy("nadie"), "siempre")).toBe(true);
    expect(canSeeOwnUsage(user("Colaborador"), policy("por_rol", ["Administrador"]), "siempre")).toBe(true);
  });

  it("the user and role forms agree", () => {
    for (const role of OFFICIAL_CINCEL_ROLES) {
      for (const mode of ["nadie", "todo_el_equipo", "por_rol", "por_persona"] as const) {
        for (const override of OVERRIDES) {
          const p = policy(mode, ["Administrador", "Colaborador"]);
          expect(canSeeOwnUsage(user(role), p, override)).toBe(canSeeOwnUsageForRole(role, p, override));
        }
      }
    }
  });
});
