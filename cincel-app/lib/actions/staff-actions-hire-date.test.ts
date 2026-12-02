// @vitest-environment node
/**
 * Fecha de ingreso (#1192): only Administrador sets or changes it, re-checked
 * in the action; the first set starts the vacation ledger via setHireDate.
 */
import { unwrapActions } from "@/tests/helpers/action-result";
import { MemberProfileInputSchema, MemberStaffInputSchema } from "@/lib/equipo/member-input";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ID = "00000000-0000-4000-8000-0000000000d1";

const { state, staffRepo, setHireDate } = vi.hoisted(() => ({
  state: { access: "Administrador", stored: null as string | null },
  staffRepo: {
    getStaffRoleLock: vi.fn(),
    updateStaff: vi.fn(async (id: string, patch: Record<string, unknown>) => ({ id, ...patch })),
    createStaff: vi.fn(async () => ({ id: "00000000-0000-4000-8000-0000000000d2" })),
    upsertStaffProfile: vi.fn(async () => ({})),
    getStaff: vi.fn(async (id: string) => ({ id })),
  },
  setHireDate: vi.fn(async () => undefined),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ db: { transaction: async (fn: (tx: unknown) => unknown) => fn({}) } }));
vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: vi.fn(async () => ({
    member: { id: "00000000-0000-4000-8000-0000000000d9" },
    email: "a@cincel.example",
    access: state.access,
  })),
}));
vi.mock("@/lib/auth/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/permissions")>()),
  resolveTeamCapabilities: () => ({
    canCreateCollaborator: true,
    canEditCollaborator: true,
    canChangeCollaboratorAccess: false,
  }),
}));
vi.mock("@/lib/repositories/staff-repository", () => staffRepo);
vi.mock("@/lib/repositories/positions-repository", () => ({}));
vi.mock("@/lib/vacations/person-balances", () => ({ setHireDate }));

import * as staffActionsModule from "./staff-actions";
const { saveMemberAction } = unwrapActions(staffActionsModule);

const input = (hireDate?: string | null, staffId: string | null = ID) => ({
  staffId,
  staff: { name: "Ana", lastName: "Pérez", email: "ana@cincel.example", phone: null, capacity: 8, availability: null, ...(hireDate === undefined ? {} : { hireDate }) },
  profile: Object.fromEntries(Object.keys(MemberProfileInputSchema.shape).map((k) => [k, null])) as never,
});

beforeEach(() => {
  vi.clearAllMocks();
  state.access = "Administrador";
  state.stored = null;
  staffRepo.getStaffRoleLock.mockImplementation(async () => ({ role: "Arquitecto", googleManaged: false, hireDate: state.stored }));
});

describe("saveMemberAction hireDate", () => {
  it("lets an administrator set it and starts the ledger on first set", async () => {
    await saveMemberAction(input("2024-03-15"));
    expect(staffRepo.updateStaff).toHaveBeenCalledWith(ID, expect.objectContaining({ hireDate: "2024-03-15" }), expect.any(String), expect.anything());
    expect(setHireDate).toHaveBeenCalledWith(ID, "2024-03-15");
  });

  it("does not call setHireDate when changing an already-set date", async () => {
    state.stored = "2023-01-01";
    await saveMemberAction(input("2024-03-15"));
    expect(setHireDate).not.toHaveBeenCalled();
  });

  it("refuses a non-administrator changing it", async () => {
    state.access = "Arquitecto";
    expect(await saveMemberAction(input("2024-03-15"))).toMatchObject({ ok: false, error: expect.stringMatching(/FORBIDDEN/) });
    expect(staffRepo.updateStaff).not.toHaveBeenCalled();
    expect(setHireDate).not.toHaveBeenCalled();
  });

  it("refuses a non-administrator setting it on a new person", async () => {
    state.access = "Arquitecto";
    expect(await saveMemberAction(input("2024-03-15", null))).toMatchObject({ ok: false, error: expect.stringMatching(/FORBIDDEN/) });
    expect(staffRepo.createStaff).not.toHaveBeenCalled();
  });

  it("lets a non-administrator save when the date is unchanged or left out", async () => {
    state.access = "Arquitecto";
    state.stored = "2023-01-01";
    await saveMemberAction(input("2023-01-01"));
    await saveMemberAction(input());
    expect(staffRepo.updateStaff).toHaveBeenCalledTimes(2);
    expect(setHireDate).not.toHaveBeenCalled();
  });
});

describe("MemberStaffInputSchema hireDate", () => {
  const base = { name: "Ana", lastName: null, email: "a@b.c", phone: null, capacity: 1, availability: null };
  it("accepts a real date, null and undefined", () => {
    for (const hireDate of ["2024-02-29", null, undefined]) {
      expect(MemberStaffInputSchema.safeParse({ ...base, hireDate }).success).toBe(true);
    }
  });
  it("rejects malformed and impossible dates", () => {
    for (const hireDate of ["15/03/2024", "2024-13-01", "2023-02-30", "x"]) {
      expect(MemberStaffInputSchema.safeParse({ ...base, hireDate }).success).toBe(false);
    }
  });
});
