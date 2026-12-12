import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ canManage: false }));
vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: vi.fn(async () => ({ member: { id: "staff-1" }, access: "Arquitecto" })),
}));
vi.mock("@/lib/auth/permissions", () => ({ canManageAppearance: () => auth.canManage }));
vi.mock("@/lib/db/client", () => ({ db: {} }));

const prefs = vi.hoisted(() => ({ row: null as { taskOpenMode: "panel" | "ventana" | null } | null }));
vi.mock("@/lib/repositories/preferences-repository", () => ({
  findUserPreferences: vi.fn(async () => prefs.row),
  upsertUserPreferences: vi.fn(async (_db: unknown, _id: string, values: { taskOpenMode: "panel" | "ventana" | null }) => {
    prefs.row = { taskOpenMode: values.taskOpenMode };
    return prefs.row;
  }),
}));

const org = vi.hoisted(() => ({ stored: { styleDefault: "visual", allowUserOverride: true, v: 3 } as Record<string, unknown> }));
vi.mock("@/lib/ui/preferences-server", () => ({ getStoredOrgAppearance: vi.fn(async () => org.stored) }));
vi.mock("@/lib/repositories/org-appearance-repository", () => ({
  writeOrgAppearance: vi.fn(async (next: (current: Record<string, unknown> | null) => Record<string, unknown>) => {
    const written = next(org.stored);
    org.stored = { ...written, v: (org.stored.v as number) + 1 };
    return org.stored;
  }),
}));

import { writeOrgAppearance } from "@/lib/repositories/org-appearance-repository";
import { upsertUserPreferences } from "@/lib/repositories/preferences-repository";

import {
  fetchMyTaskOpenModeAction,
  setMyTaskOpenModeAction,
  setOrgTaskOpenModeDefaultAction,
} from "./task-open-mode-actions";

beforeEach(() => {
  vi.clearAllMocks();
  auth.canManage = false;
  prefs.row = null;
  org.stored = { styleDefault: "visual", allowUserOverride: true, v: 3 };
});

describe("task open mode actions (#1301)", () => {
  it("defaults to the panel with no own choice and no org default", async () => {
    expect(await fetchMyTaskOpenModeAction()).toEqual({ mode: "panel", own: null, orgDefault: "panel", canMakeDefault: false });
  });

  it("follows the org default until the viewer picks, and the viewer's pick wins", async () => {
    org.stored = { ...org.stored, taskOpenModeDefault: "ventana" };
    expect((await fetchMyTaskOpenModeAction()).mode).toBe("ventana");

    const result = await setMyTaskOpenModeAction("panel");
    expect(upsertUserPreferences).toHaveBeenCalledWith({}, "staff-1", { taskOpenMode: "panel" });
    expect(result).toEqual({ ok: true, data: { mode: "panel", own: "panel", orgDefault: "ventana", canMakeDefault: false } });

    expect(await setMyTaskOpenModeAction(null)).toEqual({
      ok: true,
      data: { mode: "ventana", own: null, orgDefault: "ventana", canMakeDefault: false },
    });
  });

  it("refuses an unknown mode", async () => {
    const result = await setMyTaskOpenModeAction("flotante" as never);
    expect(result.ok).toBe(false);
    expect(upsertUserPreferences).not.toHaveBeenCalled();
  });

  it("Hacer predeterminado is forbidden without canManageAppearance and never writes", async () => {
    expect(await setOrgTaskOpenModeDefaultAction("ventana")).toEqual({ ok: false, error: "FORBIDDEN: appearance edit" });
    expect(writeOrgAppearance).not.toHaveBeenCalled();
  });

  it("Hacer predeterminado sets the org default and keeps the rest of the appearance", async () => {
    auth.canManage = true;
    const result = await setOrgTaskOpenModeDefaultAction("ventana");
    expect(result).toEqual({ ok: true, data: { mode: "ventana", own: null, orgDefault: "ventana", canMakeDefault: true } });
    expect(org.stored).toMatchObject({ styleDefault: "visual", allowUserOverride: true, taskOpenModeDefault: "ventana", v: 4 });
  });
});
