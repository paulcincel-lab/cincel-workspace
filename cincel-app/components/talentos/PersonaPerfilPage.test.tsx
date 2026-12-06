// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { Suspense } from "react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/personas/equipo/x",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/actions/page-data/talentos-v2-actions", () => ({}));
vi.mock("@/lib/actions/page-data/personas-actions", () => ({}));
vi.mock("@/lib/actions/people-actions", () => ({ fetchPersonaDetailAction: vi.fn() }));
vi.mock("@/lib/actions/positions-actions", () => ({ fetchPositionsAction: vi.fn() }));
vi.mock("@/lib/actions/talentos-actions", () => ({
  updatePersonaLaboralAction: vi.fn(),
  addPersonaSkillAction: vi.fn(),
  removePersonaSkillAction: vi.fn(),
  reorderPersonaSkillsAction: vi.fn(),
}));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { resetPersonasUi } from "@/lib/stores/personas-ui";
import type { PersonaPerfil } from "@/lib/types/talentos-v2";

import { PERFIL_ID, perfilFixture } from "./perfil.fixtures";
import { PersonaPerfilPage } from "./PersonaPerfilPage";

function renderPerfil(perfil: PersonaPerfil | null, props: Partial<React.ComponentProps<typeof PersonaPerfilPage>> = {}) {
  const client = createTestQueryClient();
  client.setQueryData(qk.personas.perfil(PERFIL_ID), perfil);
  client.setQueryData(qk.personas.skills(PERFIL_ID), { skills: [], suggestions: [] });
  client.setQueryData(qk.personas.experiencia(PERFIL_ID), { items: [], total: 0 });
  client.setQueryData(qk.personas.analisis(PERFIL_ID), null);
  client.setQueryData(qk.personas.bienestar(PERFIL_ID), { assigned: [], catalog: [] });
  client.setQueryData(qk.personas.reviews(PERFIL_ID), { reviews: [], canWrite: false });
  client.setQueryData(qk.personas.detail(PERFIL_ID), null);
  return renderWithQueryClient(
    <Suspense fallback={null}>
      <PersonaPerfilPage staffId={PERFIL_ID} {...props} />
    </Suspense>,
    { client },
  );
}

beforeEach(resetPersonasUi);
afterEach(cleanup);

describe("PersonaPerfilPage", () => {
  it("shows the header with the contact list, birthday and the personal data the server sent", () => {
    renderPerfil(perfilFixture());
    expect(screen.getByRole("heading", { level: 1, name: "Alejandro Torres" })).toBeTruthy();
    expect(screen.getByText("Arquitecto | Área Construcción")).toBeTruthy();
    expect(screen.getByRole("link", { name: "alejandro@cincel.mx" }).getAttribute("href")).toBe("mailto:alejandro@cincel.mx");
    expect(screen.getByRole("link", { name: "+52 55 4876 2210" }).getAttribute("href")).toMatch(/^tel:/);
    expect(screen.getByText("14 de marzo")).toBeTruthy();
    expect(screen.getByText(/Av\. Tamaulipas 204/)).toBeTruthy();
    expect(screen.getByText(/Mariana López \(Pareja\)/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Personas" }).getAttribute("href")).toBe("/personas");
  });

  it("does not render address or emergency contact without the private block (D13)", () => {
    renderPerfil(perfilFixture({ private: null }));
    expect(screen.queryByText(/Dirección:/)).toBeNull();
    expect(screen.queryByText(/Contacto de emergencia:/)).toBeNull();
    expect(screen.getByText("14 de marzo")).toBeTruthy();
  });

  it("gates Editar and Cambiar foto by what the viewer can do", () => {
    const { unmount } = renderPerfil(perfilFixture());
    expect(screen.getAllByRole("button", { name: "Editar" }).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Subir foto" })).toBeTruthy();
    unmount();
    renderPerfil(
      perfilFixture({ photoUrl: "/api/staff/x/photo", can: { edit: false, changePhoto: false, manageSkills: false, manageReviews: false, manageBenefits: false } }),
    );
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    expect(screen.queryByRole("button", { name: /foto/i })).toBeNull();
  });

  it("shows Vacaciones and Información laboral", () => {
    renderPerfil(perfilFixture(), { isSelf: true, canDecideVacations: true });
    expect(screen.getByText("Vacaciones")).toBeTruthy();
    expect(screen.getByText("Información laboral")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Mis vacaciones" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Solicitudes del equipo" })).toBeTruthy();
  });

  it("shows the not-found state for a missing person", () => {
    renderPerfil(null);
    expect(screen.getByText("Persona no encontrada")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Volver a personas" }).getAttribute("href")).toBe("/personas");
  });
});
