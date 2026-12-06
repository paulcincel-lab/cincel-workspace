import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ canViewClients: true, enabled: true }));

vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: async () => ({ member: { id: "s1", name: "Ana" }, access: "Colaborador" }),
}));
vi.mock("@/lib/auth/permissions", () => ({
  resolveClientsCapabilities: () => ({ canViewClients: state.canViewClients }),
}));
vi.mock("@/lib/clientes-v2/flags", () => ({
  get CLIENTES_V2_ENABLED() {
    return state.enabled;
  },
}));

import { clientesNavItem } from "./clientes";

const SESSION = { staffId: "s1", name: "Ana", role: "Colaborador", isAdmin: false, photoUrl: null };

beforeEach(() => {
  state.canViewClients = true;
  state.enabled = true;
});

describe("clientes nav item", () => {
  it("is the Clientes link, between Proyectos (40) and Personas (50)", async () => {
    expect(await clientesNavItem.resolve(SESSION)).toMatchObject({ key: "clientes", label: "Clientes", href: "/clientes" });
    expect(clientesNavItem.section).toBe("items");
    expect(clientesNavItem.order).toBeGreaterThan(40);
    expect(clientesNavItem.order).toBeLessThan(50);
  });

  it("is hidden while the flag is off", async () => {
    state.enabled = false;
    expect(await clientesNavItem.resolve(SESSION)).toBeNull();
  });

  it("is hidden for viewers who can't view clients", async () => {
    state.canViewClients = false;
    expect(await clientesNavItem.resolve(SESSION)).toBeNull();
  });
});
