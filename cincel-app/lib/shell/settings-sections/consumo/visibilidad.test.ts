import { describe, expect, it, vi } from "vitest";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";

vi.mock("@/lib/auth/ajustes-segments", () => ({
  isSettingsAdministrator: (user: { admin?: boolean } | null) => Boolean(user?.admin),
}));
vi.mock("@/components/ajustes/ConsumoVisibilidadSection", () => ({ ConsumoVisibilidadSection: () => null }));
vi.mock("@/components/ajustes/ConsumoSections", () => ({
  ConsumoFiltros: () => null,
  ConsumoIndicadores: () => null,
  ConsumoGraficas: () => null,
  ConsumoPersonas: () => null,
}));
vi.mock("@/lib/auth/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/permissions")>()),
  canViewUsage: () => true,
}));

import { CONSUMO_SECTIONS } from "./index";
import { visibleSettingsSections } from "../visible";

const admin = { admin: true } as unknown as AuthenticatedUser;
const other = { admin: false } as unknown as AuthenticatedUser;

describe("consumo visibilidad section", () => {
  it("is registered in CONSUMO_SECTIONS above the #1189 sections", () => {
    const entry = CONSUMO_SECTIONS.find((s) => s.name === "visibilidad");
    expect(entry?.page).toBe("consumo");
    expect(entry!.order).toBeGreaterThan(50);
  });

  it("is visible to administrators only", () => {
    expect(visibleSettingsSections(CONSUMO_SECTIONS, admin).map((s) => s.name)).toContain("visibilidad");
    expect(visibleSettingsSections(CONSUMO_SECTIONS, other).map((s) => s.name)).not.toContain("visibilidad");
  });
});
