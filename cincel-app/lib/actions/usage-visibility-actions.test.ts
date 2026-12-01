// @vitest-environment node
/**
 * Usage visibility writes (#1190): administrators only, zod-validated,
 * Administrador kept on, and every change logged in the history.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_USAGE_VISIBILITY } from "@/lib/metering/schemas";

const ADMIN = { member: { id: "admin-1" }, access: "Administrador" };
const COLLABORATOR = { member: { id: "c-1" }, access: "Colaborador" };
const currentUser = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/lib/auth/session", () => ({ requireCapabilityUser: vi.fn(async () => currentUser.value) }));

const store = vi.hoisted(() => ({ raw: null as string | null }));
vi.mock("@/lib/repositories/app-settings-repository", () => ({
  getAppSetting: vi.fn(async () => store.raw),
  setAppSetting: vi.fn(async (_key: string, value: string | null) => {
    store.raw = value;
    return new Date();
  }),
}));

const history = vi.hoisted(() => ({ recordChange: vi.fn(async () => undefined) }));
vi.mock("@/lib/repositories/history-repository", () => history);

const repo = vi.hoisted(() => ({
  override: "hereda" as string,
  getUsageVisibilityOverride: vi.fn(async () => repo.override),
  setUsageVisibilityOverride: vi.fn(async (_id: string, o: string) => {
    repo.override = o;
    return { ok: true as const };
  }),
}));
vi.mock("@/lib/repositories/metering-repository", () => repo);
vi.mock("@/lib/repositories/staff-repository", () => ({ staffExists: vi.fn(async () => true) }));

import { saveUsageVisibilityPolicyAction, setUsageVisibilityOverrideAction } from "./usage-visibility-actions";

const STAFF = "3f1d5a2e-8b7c-4d6e-9a10-2b3c4d5e6f70";

beforeEach(() => {
  vi.clearAllMocks();
  currentUser.value = ADMIN;
  store.raw = null;
  repo.override = "hereda";
});

describe("saveUsageVisibilityPolicyAction", () => {
  it("is for administrators only", async () => {
    currentUser.value = COLLABORATOR;
    const result = await saveUsageVisibilityPolicyAction({ ...DEFAULT_USAGE_VISIBILITY, mode: "todo_el_equipo" });
    expect(result).toEqual({ ok: false, error: expect.stringContaining("FORBIDDEN") });
    expect(store.raw).toBeNull();
    expect(history.recordChange).not.toHaveBeenCalled();
  });

  it("stores the policy, keeps Administrador on and logs the change", async () => {
    const result = await saveUsageVisibilityPolicyAction({
      mode: "por_rol",
      roles: ["Arquitecto Senior"],
      detail: "tokens_y_costo",
      showPersonalLimit: true,
    });
    expect(result.ok).toBe(true);
    const saved = JSON.parse(store.raw ?? "{}");
    expect(saved.version).toBe(1);
    expect(saved.data.roles).toEqual(["Administrador", "Arquitecto Senior"]);
    expect(history.recordChange).toHaveBeenCalledWith(
      expect.objectContaining({ entity: "staff", actorId: "admin-1", field: "consumo_visibilidad" }),
    );
  });

  it("rejects a malformed policy", async () => {
    const result = await saveUsageVisibilityPolicyAction({ mode: "todos" } as never);
    expect(result.ok).toBe(false);
    expect(store.raw).toBeNull();
  });

  it("does not log when nothing changed", async () => {
    await saveUsageVisibilityPolicyAction(DEFAULT_USAGE_VISIBILITY);
    expect(history.recordChange).not.toHaveBeenCalled();
  });
});

describe("setUsageVisibilityOverrideAction", () => {
  it("is for administrators only", async () => {
    currentUser.value = COLLABORATOR;
    const result = await setUsageVisibilityOverrideAction({ staffId: STAFF, override: "siempre" });
    expect(result.ok).toBe(false);
    expect(repo.setUsageVisibilityOverride).not.toHaveBeenCalled();
  });

  it("sets the override and logs it against the person", async () => {
    const result = await setUsageVisibilityOverrideAction({ staffId: STAFF, override: "nunca" });
    expect(result).toEqual({ ok: true, data: { staffId: STAFF, override: "nunca" } });
    expect(repo.setUsageVisibilityOverride).toHaveBeenCalledWith(STAFF, "nunca");
    expect(history.recordChange).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: "staff",
        entityId: STAFF,
        actorId: "admin-1",
        field: "consumo_visibilidad_persona",
        before: "hereda",
        after: "nunca",
      }),
    );
  });

  it("rejects an unknown override and an invalid id", async () => {
    expect((await setUsageVisibilityOverrideAction({ staffId: STAFF, override: "quizas" as never })).ok).toBe(false);
    expect((await setUsageVisibilityOverrideAction({ staffId: "x", override: "siempre" })).ok).toBe(false);
  });
});
