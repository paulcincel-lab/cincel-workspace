// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { testUser } from "@/tests/unit/fixtures/horario";

const navigation = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
  redirect: vi.fn(),
  unstable_rethrow: vi.fn((err: unknown) => {
    if (err instanceof Error && err.message.startsWith("NEXT_")) throw err;
  }),
}));
vi.mock("next/navigation", () => navigation);

const session = vi.hoisted(() => ({ current: null as AuthenticatedUser | null }));
vi.mock("@/lib/auth/session", () => ({
  requirePageCapability: vi.fn(async (cap: (user: AuthenticatedUser) => boolean) => {
    if (!session.current || !cap(session.current)) navigation.notFound();
    return session.current;
  }),
}));

import ConsumoSegmentLayout from "./layout";
import { AJUSTES_SEGMENT_CAPABILITY } from "@/lib/auth/ajustes-segments";
import { consumoFiltrosSection } from "@/lib/shell/settings-sections/consumo/filtros";
import { consumoGraficasSection } from "@/lib/shell/settings-sections/consumo/graficas";
import { consumoIndicadoresSection } from "@/lib/shell/settings-sections/consumo/indicadores";
import { consumoPersonasSection } from "@/lib/shell/settings-sections/consumo/personas";

const OTHER_ROLES = ["Dirección", "Jefe de Taller", "Jefe de Construcción", "Arquitecto Senior", "Arquitecto Junior", "Colaborador", "Pasante / Servicio Social", "Otros"];

beforeEach(() => {
  session.current = null;
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("/ajustes/consumo segment guard", () => {
  it("opens for Administrador only by default", async () => {
    session.current = testUser("Administrador");
    await expect(ConsumoSegmentLayout({ children: "ok" })).resolves.toBe("ok");
    for (const role of OTHER_ROLES) {
      session.current = testUser(role);
      await expect(ConsumoSegmentLayout({ children: "ok" })).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });

  it("404s without a session", async () => {
    await expect(ConsumoSegmentLayout({ children: "ok" })).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("shares the capability with the nav and the sections", () => {
    const admin = testUser("Administrador");
    const other = testUser("Colaborador");
    expect(AJUSTES_SEGMENT_CAPABILITY.consumo(admin)).toBe(true);
    expect(AJUSTES_SEGMENT_CAPABILITY.consumo(other)).toBe(false);
    for (const section of [consumoFiltrosSection, consumoIndicadoresSection, consumoGraficasSection, consumoPersonasSection]) {
      expect(section.page).toBe("consumo");
      expect(section.visible(admin)).toBe(true);
      expect(section.visible(other)).toBe(false);
    }
  });
});
