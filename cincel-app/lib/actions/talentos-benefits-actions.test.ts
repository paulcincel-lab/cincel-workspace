// @vitest-environment node
/** Bienestar Cincel writes (#1286): `canManagePeople` guard, parsing and the repository calls. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ manage: true }));
const repo = vi.hoisted(() => ({
  createBenefit: vi.fn(),
  updateBenefit: vi.fn(),
  setStaffBenefits: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({ db: {} }));
vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: vi.fn(async () => ({ member: { id: "actor-1" }, access: "Administrador" })),
}));
vi.mock("@/lib/auth/permissions", () => ({ canManagePeople: vi.fn(() => state.manage) }));
vi.mock("@/lib/repositories/benefits-repository", () => repo);
vi.mock("@/lib/repositories/performance-reviews-repository", () => ({}));
vi.mock("@/lib/talentos-v2/reviews", () => ({ resolveReviewAccess: vi.fn() }));

import { createBenefitAction, setPersonaBenefitsAction, updateBenefitAction } from "@/lib/actions/talentos-actions";

const ID = "22222222-2222-4222-8222-222222222222";
const STAFF = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  state.manage = true;
});

describe("prestaciones actions", () => {
  it("answers FORBIDDEN without canManagePeople", async () => {
    state.manage = false;
    expect(await createBenefitAction({ name: "Gimnasio" })).toEqual({ ok: false, error: "FORBIDDEN" });
    expect(await updateBenefitAction({ id: ID, patch: { active: false } })).toEqual({ ok: false, error: "FORBIDDEN" });
    expect(await setPersonaBenefitsAction({ staffId: STAFF, benefitIds: [] })).toEqual({ ok: false, error: "FORBIDDEN" });
    expect(repo.createBenefit).not.toHaveBeenCalled();
  });

  it("creates with trimmed fields and null for empty text", async () => {
    repo.createBenefit.mockResolvedValue({ id: ID });
    const result = await createBenefitAction({ name: "  Gimnasio ", icon: "dumbbell", description: "" });
    expect(result).toEqual({ ok: true, data: { id: ID } });
    expect(repo.createBenefit).toHaveBeenCalledWith({ name: "Gimnasio", icon: "dumbbell", description: null });
  });

  it("rejects an empty name as INVALID", async () => {
    const result = await createBenefitAction({ name: "   " });
    expect(result.ok).toBe(false);
    expect(repo.createBenefit).not.toHaveBeenCalled();
  });

  it("updates and archives through the patch", async () => {
    repo.updateBenefit.mockResolvedValue({ id: ID });
    await updateBenefitAction({ id: ID, patch: { active: false } });
    expect(repo.updateBenefit).toHaveBeenCalledWith(ID, { active: false });
  });

  it("replaces the prestaciones of a person as the actor", async () => {
    repo.setStaffBenefits.mockResolvedValue(undefined);
    const result = await setPersonaBenefitsAction({ staffId: STAFF, benefitIds: [ID] });
    expect(result).toEqual({ ok: true, data: { staffId: STAFF } });
    expect(repo.setStaffBenefits).toHaveBeenCalledWith(STAFF, [ID], "actor-1");
  });
});
