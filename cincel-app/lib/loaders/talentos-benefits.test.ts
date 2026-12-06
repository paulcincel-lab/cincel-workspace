// @vitest-environment node
/** Bienestar Cincel loaders (#1286): who reads the catalog and what a profile gets. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ manage: true, exists: true }));
const repo = vi.hoisted(() => ({
  listBenefits: vi.fn(),
  listStaffBenefits: vi.fn(),
  staffExists: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", () => ({ db: {} }));
vi.mock("@/lib/auth/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/permissions")>()),
  canManagePeople: vi.fn(() => state.manage),
}));
vi.mock("@/lib/repositories/benefits-repository", () => repo);

import { loadBeneficiosCatalog, loadPersonaBienestar } from "@/lib/loaders/talentos-v2";
import type { AuthenticatedUser } from "@/lib/auth/auth-service";

const USER = { member: { id: "u1" }, access: "Administrador" } as unknown as AuthenticatedUser;
const gym = { id: "b1", name: "Gimnasio", icon: null, description: null, active: true, sortOrder: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  state.manage = true;
  repo.staffExists.mockImplementation(async () => state.exists);
  state.exists = true;
});

describe("loadBeneficiosCatalog", () => {
  it("returns the whole catalog, archived included, to canManagePeople", async () => {
    repo.listBenefits.mockResolvedValue([gym]);
    expect(await loadBeneficiosCatalog(USER)).toEqual({ benefits: [gym] });
    expect(repo.listBenefits).toHaveBeenCalledWith();
  });

  it("is FORBIDDEN without canManagePeople", async () => {
    state.manage = false;
    await expect(loadBeneficiosCatalog(USER)).rejects.toThrow("FORBIDDEN");
  });
});

describe("loadPersonaBienestar", () => {
  it("returns the assigned prestaciones and the active catalog", async () => {
    repo.listStaffBenefits.mockResolvedValue([gym]);
    repo.listBenefits.mockResolvedValue([gym]);
    expect(await loadPersonaBienestar(USER, { id: "s1" })).toEqual({ assigned: [gym], catalog: [gym] });
    expect(repo.listBenefits).toHaveBeenCalledWith({ activeOnly: true });
  });

  it("is empty for an unknown person", async () => {
    state.exists = false;
    expect(await loadPersonaBienestar(USER, { id: "s1" })).toEqual({ assigned: [], catalog: [] });
    expect(repo.listStaffBenefits).not.toHaveBeenCalled();
  });
});
