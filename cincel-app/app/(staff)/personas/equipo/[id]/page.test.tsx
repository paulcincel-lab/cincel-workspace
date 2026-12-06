import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
);
const loadPersonaDetail = vi.hoisted(() => vi.fn());
const loaders = vi.hoisted(() => ({
  loadPersonaPerfil: vi.fn(),
  loadPersonaSkills: vi.fn(async () => []),
  loadPersonaExperiencia: vi.fn(async () => []),
  loadPersonaAnalisis: vi.fn(async () => null),
  loadPersonaBienestar: vi.fn(async () => null),
  loadPersonaReviews: vi.fn(async () => null),
}));
const USER = vi.hoisted(() => ({ member: { id: "s-viewer" }, email: "", access: "Colaborador" }));

vi.mock("next/navigation", () => ({ notFound }));
vi.mock("@/lib/auth/session", () => ({ requireCapabilityUser: vi.fn(async () => USER) }));
vi.mock("@/lib/auth/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/permissions")>()),
  canDecideVacations: () => false,
}));
vi.mock("./load-persona-detail", () => ({ loadPersonaDetail }));
vi.mock("@/lib/loaders/talentos-v2", () => loaders);
vi.mock("@/components/personas/PersonaDetail", () => ({ PersonaDetailScreen: () => null }));
vi.mock("@/components/talentos/PersonaPerfilPage", () => ({ PersonaPerfilPage: () => null }));
// One request-scoped client per test (React `cache` does not memoize outside a server render).
const server = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/query/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/query/server")>()),
  getQueryClient: () => server.client,
}));

import { PersonaPerfilPage } from "@/components/talentos/PersonaPerfilPage";
import { createTestQueryClient } from "@/lib/query/test-utils";
import { personaPerfilOptions } from "@/lib/query/options/talentos-v2";

import PersonaDetallePage from "./page";

const ID = "6f1c2a7e-3b4d-4c5e-8f90-1a2b3c4d5e6f";

beforeEach(() => {
  notFound.mockClear();
  loadPersonaDetail.mockReset().mockResolvedValue(null);
  loaders.loadPersonaPerfil.mockReset();
  server.client = createTestQueryClient();
});

type HydrateElement = ReactElement<{ children: ReactElement<{ staffId: string; isSelf: boolean; canDecideVacations: boolean }> }>;

describe("/personas/equipo/[id]", () => {
  it("prefetches the worker profile for the viewer and renders it under Hydrate", async () => {
    const perfil = { id: ID };
    loaders.loadPersonaPerfil.mockResolvedValue(perfil);
    const element = (await PersonaDetallePage({ params: Promise.resolve({ id: ID }) })) as HydrateElement;
    expect(loaders.loadPersonaPerfil).toHaveBeenCalledWith(USER, { id: ID });
    expect(element.props.children.type).toBe(PersonaPerfilPage);
    expect(element.props.children.props).toEqual({ staffId: ID, isSelf: false, canDecideVacations: false });
    const client = server.client as ReturnType<typeof createTestQueryClient>;
    expect(client.getQueryData(personaPerfilOptions(ID).queryKey)).toBe(perfil);
    expect(notFound).not.toHaveBeenCalled();
  });

  it("shows the standard not-found state when there is no profile", async () => {
    loaders.loadPersonaPerfil.mockResolvedValue(null);
    await expect(PersonaDetallePage({ params: Promise.resolve({ id: ID }) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it("shows the not-found state for an id that is not a uuid", async () => {
    await expect(PersonaDetallePage({ params: Promise.resolve({ id: "missing" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(loaders.loadPersonaPerfil).not.toHaveBeenCalled();
  });
});
