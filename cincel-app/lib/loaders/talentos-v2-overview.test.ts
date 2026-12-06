// @vitest-environment node
/** Personas overview loader (#1279) with mocked reads: gate, join and privacy of the absence. */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";

const mocks = vi.hoisted(() => ({
  canViewTeam: true,
  listStaff: vi.fn(),
  tasks: vi.fn(),
  projects: vi.fn(),
  photos: vi.fn(),
  absences: vi.fn(),
  etapas: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", () => ({ db: { select: vi.fn() } }));
vi.mock("@/lib/auth/permissions", () => ({ resolveTeamCapabilities: vi.fn(() => ({ canViewTeam: mocks.canViewTeam })) }));
vi.mock("@/lib/etapas/compat", () => ({ canSeeAdminData: vi.fn(() => false) }));
vi.mock("@/lib/time-tracking/settings", () => ({ TIME_TRACKING_TIME_ZONE: "America/Mexico_City" }));
vi.mock("@/lib/repositories/staff-repository", () => ({ listStaff: mocks.listStaff }));
vi.mock("@/lib/repositories/people-repository", () => ({
  listAssignedOpenTasks: mocks.tasks,
  listActiveProjectsByStaff: mocks.projects,
  staffIdsWithPhoto: mocks.photos,
}));
vi.mock("@/lib/repositories/workflows-repository", () => ({ listEtapasNav: mocks.etapas }));
vi.mock("@/lib/vacations/approved-absences", () => ({ approvedAbsences: mocks.absences }));

import { loadPersonasOverview } from "@/lib/loaders/talentos-v2";

const user = { member: { id: "viewer" } } as unknown as AuthenticatedUser;
const ALL = { q: "", area: null, estado: "todos" } as const;

const member = (id: string, patch: Record<string, unknown> = {}) => ({
  id,
  name: id,
  lastName: null,
  email: `${id}@cincel.mx`,
  capacity: 10,
  active: true,
  positions: [{ id: "p", name: "Arquitecto" }],
  candidatePhases: [{ id: "f", name: "Fase", sortOrder: 0, workflowName: "Diseño" }],
  ...patch,
});

beforeEach(() => {
  mocks.canViewTeam = true;
  mocks.listStaff.mockResolvedValue([member("ana"), member("bruno", { active: false }), member("carla", { candidatePhases: [] })]);
  mocks.tasks.mockResolvedValue(new Map([["ana", [{}, {}, {}, {}, {}]]]));
  mocks.projects.mockResolvedValue(new Map([["ana", [{}, {}]]]));
  mocks.photos.mockResolvedValue(new Set(["ana"]));
  mocks.absences.mockResolvedValue([{ staffId: "carla", from: "x", to: "x", kind: "enfermedad" }]);
  mocks.etapas.mockResolvedValue([{ id: "e", key: "diseno", name: "Diseño", sortOrder: 1 }]);
});

describe("loadPersonasOverview", () => {
  it("is FORBIDDEN without team access", async () => {
    mocks.canViewTeam = false;
    await expect(loadPersonasOverview(user, ALL)).rejects.toThrow("FORBIDDEN");
  });

  it("joins active staff with load, projects, photo, área and today's absence", async () => {
    const out = await loadPersonasOverview(user, ALL);
    expect(out).toMatchObject({ total: 2, activos: 1, enVacaciones: 1, areas: [{ area: "Diseño", count: 1 }] });
    expect(out.cards[0]).toMatchObject({
      id: "ana",
      puesto: "Arquitecto",
      area: "Diseño",
      activeProjects: 2,
      loadPct: 50,
      photoUrl: "/api/staff/ana/photo",
      onVacation: false,
    });
    expect(out.cards[1]).toMatchObject({ id: "carla", area: null, onVacation: true, photoUrl: null });
    expect(JSON.stringify(out)).not.toContain("enfermedad");
  });

  it("returns an empty overview without active staff", async () => {
    mocks.listStaff.mockResolvedValue([]);
    expect(await loadPersonasOverview(user, ALL)).toEqual({ total: 0, areas: [], activos: 0, enVacaciones: 0, cards: [] });
  });
});
