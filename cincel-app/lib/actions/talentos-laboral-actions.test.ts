// @vitest-environment node
/** Información laboral write (#1281, #1282): `canManagePeople` guard, parsing and the repository call. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ manage: true }));
const repo = vi.hoisted(() => ({ setStaffContractType: vi.fn() }));

vi.mock("@/lib/db/client", () => ({ db: {} }));
vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: vi.fn(async () => ({ member: { id: "actor-1" }, access: "Administrador" })),
}));
vi.mock("@/lib/auth/permissions", () => ({ canManagePeople: vi.fn(() => state.manage) }));
vi.mock("@/lib/repositories/staff-repository", () => repo);
vi.mock("@/lib/repositories/benefits-repository", () => ({}));
vi.mock("@/lib/repositories/performance-reviews-repository", () => ({}));
vi.mock("@/lib/repositories/staff-skills-repository", () => ({}));
vi.mock("@/lib/talentos-v2/reviews", () => ({ resolveReviewAccess: vi.fn() }));

import { updatePersonaLaboralAction } from "@/lib/actions/talentos-actions";
import { CONTRACT_TYPES } from "@/lib/types/talentos-v2";

const STAFF = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  state.manage = true;
});

describe("updatePersonaLaboralAction", () => {
  it("answers FORBIDDEN without canManagePeople and writes nothing", async () => {
    state.manage = false;
    expect(await updatePersonaLaboralAction({ staffId: STAFF, contractType: null })).toEqual({ ok: false, error: "FORBIDDEN" });
    expect(repo.setStaffContractType).not.toHaveBeenCalled();
  });

  it("saves the tipo de contrato with the actor", async () => {
    repo.setStaffContractType.mockResolvedValue({ staffId: STAFF });
    const contractType = CONTRACT_TYPES[0];
    expect(await updatePersonaLaboralAction({ staffId: STAFF, contractType })).toEqual({ ok: true, data: { staffId: STAFF } });
    expect(repo.setStaffContractType).toHaveBeenCalledWith({ staffId: STAFF, contractType, actorId: "actor-1" });
  });

  it("clears the tipo de contrato with null", async () => {
    repo.setStaffContractType.mockResolvedValue({ staffId: STAFF });
    await updatePersonaLaboralAction({ staffId: STAFF, contractType: null });
    expect(repo.setStaffContractType).toHaveBeenCalledWith({ staffId: STAFF, contractType: null, actorId: "actor-1" });
  });

  it("answers INVALID for a bad staff id", async () => {
    const result = await updatePersonaLaboralAction({ staffId: "nope", contractType: null });
    expect(result.ok).toBe(false);
    expect(repo.setStaffContractType).not.toHaveBeenCalled();
  });
});
