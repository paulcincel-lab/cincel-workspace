import { describe, expect, it, vi } from "vitest";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";

vi.mock("@/components/ajustes/ConsumoAlertasCard", () => ({ ConsumoAlertasCard: () => null }));
vi.mock("@/lib/auth/ajustes-segments", () => ({
  isSettingsAdministrator: (user: { admin?: boolean } | null) => Boolean(user?.admin),
}));
vi.mock("@/components/ajustes/ConsumoSections", () => ({
  ConsumoFiltros: () => null,
  ConsumoIndicadores: () => null,
  ConsumoPersonas: () => null,
  ConsumoGraficas: () => null,
}));

vi.mock("./visibilidad", () => ({ consumoVisibilidadSection: { page: "consumo", name: "visibilidad", order: 50, visible: () => false, Component: () => null } }));

import { CONSUMO_SECTIONS } from "./index";

describe("consumo alertas section (#1191)", () => {
  const entry = CONSUMO_SECTIONS.find((s) => s.name === "alertas");

  it("is registered on the consumo page", () => {
    expect(entry).toBeDefined();
    expect(entry?.page).toBe("consumo");
  });

  it("is visible to administrators only", () => {
    expect(entry?.visible({ admin: true } as unknown as AuthenticatedUser)).toBe(true);
    expect(entry?.visible({ admin: false } as unknown as AuthenticatedUser)).toBe(false);
  });
});
