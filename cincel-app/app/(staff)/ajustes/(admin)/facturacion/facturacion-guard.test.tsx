// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { testUser } from "@/tests/unit/fixtures/horario";

vi.mock("@/lib/auth/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/permissions")>()),
  canViewBilling: (user: AuthenticatedUser | null) => user?.access === "Administrador",
  canManageAppearance: () => false,
  canManageGeneralSettings: () => false,
  canManageTimeTracking: () => false,
  canViewTeamHours: () => false,
  canViewUsage: () => false,
  canDecideVacations: () => false,
}));

const NOT_FOUND = "NEXT_NOT_FOUND";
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

vi.mock("@/components/ajustes/FacturacionSections", () => ({
  FacturacionEstado: () => null,
  FacturacionKpis: () => null,
  FacturacionCostoDia: () => null,
  FacturacionDesglose: () => null,
  FacturacionFacturas: () => null,
  FacturacionPago: () => null,
}));

import AjustesFacturacionLayout from "./layout";
import { AJUSTES_SEGMENT_CAPABILITY, resolveAjustesSegments } from "@/lib/auth/ajustes-segments";
import { FACTURACION_SECTIONS } from "@/lib/shell/settings-sections/facturacion";

const OTHER_ROLES = ["Dirección", "Jefe de Taller", "Jefe de Construcción", "Arquitecto Senior", "Arquitecto Junior", "Colaborador", "Pasante / Servicio Social", "Otros"];

beforeEach(() => {
  session.current = null;
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("/ajustes/facturacion segment guard", () => {
  it("admits an Administrador", async () => {
    session.current = testUser("Administrador");
    await expect(AjustesFacturacionLayout({ children: "contenido" })).resolves.toBe("contenido");
  });

  it.each(OTHER_ROLES)("404 for %s", async (access) => {
    session.current = testUser(access);
    await expect(AjustesFacturacionLayout({ children: null })).rejects.toThrow(NOT_FOUND);
  });

  it("shows the nav item only to those who can open the page", () => {
    expect(resolveAjustesSegments(testUser("Administrador")).facturacion).toBe(true);
    for (const access of OTHER_ROLES) {
      expect(resolveAjustesSegments(testUser(access)).facturacion).toBe(false);
      expect(AJUSTES_SEGMENT_CAPABILITY.facturacion(testUser(access))).toBe(false);
    }
  });
});

describe("Facturación sections", () => {
  it("are visible to an admin only, in order", () => {
    const names = (access: string) => FACTURACION_SECTIONS.filter((s) => s.visible(testUser(access))).map((s) => s.name);
    expect(names("Administrador")).toEqual(["estado", "resumen", "costo-por-dia", "desglose", "facturas", "metodo-de-pago"]);
    expect(names("Colaborador")).toEqual([]);
    expect(FACTURACION_SECTIONS.map((s) => s.order)).toEqual([10, 20, 30, 40, 50, 60]);
    expect(FACTURACION_SECTIONS.every((s) => s.page === "facturacion")).toBe(true);
  });
});
