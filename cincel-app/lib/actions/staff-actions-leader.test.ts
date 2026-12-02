// @vitest-environment node
/** Líder directo (#1192): admin-only, re-checked in the action, never the person themself. */
import { unwrapActions } from "@/tests/helpers/action-result";
import { MemberProfileInputSchema } from "@/lib/equipo/member-input";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ID = "00000000-0000-4000-8000-0000000000d1";
const LEADER = "00000000-0000-4000-8000-0000000000e1";

const { state, staffRepo, setStaffLeader } = vi.hoisted(() => ({
  state: { access: "Administrador" },
  staffRepo: {
    getStaffRoleLock: vi.fn(async () => ({ role: "Arquitecto", googleManaged: false, hireDate: null })),
    updateStaff: vi.fn(async (id: string) => ({ id })),
    createStaff: vi.fn(async () => ({ id: "00000000-0000-4000-8000-0000000000d2" })),
    upsertStaffProfile: vi.fn(async () => ({})),
    getStaff: vi.fn(async (id: string) => ({ id })),
  },
  setStaffLeader: vi.fn(async () => true),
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
  resolveTeamCapabilities: () => ({ canCreateCollaborator: true, canEditCollaborator: true, canChangeCollaboratorAccess: false }),
}));
vi.mock("@/lib/repositories/staff-repository", () => staffRepo);
vi.mock("@/lib/repositories/positions-repository", () => ({}));
vi.mock("@/lib/repositories/staff-leader-repository", () => ({ setStaffLeader }));
vi.mock("@/lib/vacations/person-balances", () => ({ setHireDate: vi.fn() }));

import * as staffActionsModule from "./staff-actions";
const { saveMemberAction } = unwrapActions(staffActionsModule);

const input = (leaderId?: string | null, staffId: string | null = ID) => ({
  staffId,
  staff: { name: "Ana", lastName: null, email: "ana@cincel.example", phone: null, capacity: 8, availability: null },
  profile: Object.fromEntries(Object.keys(MemberProfileInputSchema.shape).map((k) => [k, null])) as never,
  ...(leaderId === undefined ? {} : { leaderId }),
});

beforeEach(() => {
  vi.clearAllMocks();
  state.access = "Administrador";
});

describe("saveMemberAction leaderId", () => {
  it("lets an administrator set the leader, with the actor for the history event", async () => {
    await saveMemberAction(input(LEADER));
    expect(setStaffLeader).toHaveBeenCalledWith({ staffId: ID, leaderId: LEADER }, expect.any(String), expect.anything());
  });

  it("lets an administrator clear it", async () => {
    await saveMemberAction(input(null));
    expect(setStaffLeader).toHaveBeenCalledWith({ staffId: ID, leaderId: null }, expect.any(String), expect.anything());
  });

  it("leaves it alone when not sent", async () => {
    await saveMemberAction(input());
    expect(setStaffLeader).not.toHaveBeenCalled();
  });

  it("refuses a non-administrator", async () => {
    state.access = "Arquitecto";
    expect(await saveMemberAction(input(LEADER))).toMatchObject({ ok: false, error: expect.stringMatching(/FORBIDDEN/) });
    expect(staffRepo.updateStaff).not.toHaveBeenCalled();
    expect(setStaffLeader).not.toHaveBeenCalled();
  });

  it("refuses the person as their own leader", async () => {
    expect(await saveMemberAction(input(ID))).toMatchObject({ ok: false });
    expect(setStaffLeader).not.toHaveBeenCalled();
  });
});
