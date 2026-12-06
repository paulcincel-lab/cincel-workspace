// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  execute: vi.fn(),
  set: vi.fn(),
  createProspect: vi.fn(),
  updateProspect: vi.fn(),
}));

vi.mock("@/lib/db/client", () => ({
  db: {
    execute: m.execute,
    update: () => ({ set: (values: unknown) => ((m.set(values), { where: () => ({ returning: async () => [{ id: "p1" }] }) })) }),
  },
}));
vi.mock("@/lib/repositories/history-repository", () => ({ recordChange: vi.fn(), recordChanges: vi.fn() }));
vi.mock("@/lib/repositories/prospects-repository", () => ({
  createProspect: m.createProspect,
  updateProspect: m.updateProspect,
  promoteProspect: vi.fn(),
}));

import { createPotencial, listPotenciales, updatePotencial, withCountryCode } from "./potenciales-repository";

const RAW = {
  id: "p1",
  name: "Casa Lomas",
  project_kind: "residencial",
  contact_name: "Ana Pérez",
  contact_phone: "+52 55 1234 5678",
  contact_email: "ana@example.com",
  stage: "propuesta_enviada",
  created_at: "2026-12-01T00:00:00.000Z",
  activity_at: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("withCountryCode", () => {
  it("adds +52 to a national number and leaves an international one", () => {
    expect(withCountryCode("55 1234 5678")).toBe("+52 55 1234 5678");
    expect(withCountryCode("+1 305 555 0100")).toBe("+1 305 555 0100");
    expect(withCountryCode("  ")).toBeNull();
    expect(withCountryCode(null)).toBeNull();
  });
});

describe("listPotenciales", () => {
  it("maps the rows and the four KPIs in two statements", async () => {
    m.execute
      .mockResolvedValueOnce([RAW])
      .mockResolvedValueOnce([{ total: 4, en_cotizacion: 2, seguimiento: 1, sin_actividad: 1 }]);
    const data = await listPotenciales({ q: "", tipoProyecto: null, estado: null }, new Date("2026-12-06T00:00:00Z"));
    expect(m.execute).toHaveBeenCalledTimes(2);
    expect(data.kpis).toEqual({ total: 4, enCotizacion: 2, seguimiento: 1, sinActividad: 1 });
    expect(data.rows).toEqual([
      {
        id: "p1",
        name: "Casa Lomas",
        projectKind: "residencial",
        contactName: "Ana Pérez",
        contactPhone: "+52 55 1234 5678",
        contactEmail: "ana@example.com",
        estado: "propuesta_enviada",
        createdAt: "2026-12-01T00:00:00.000Z",
        lastActivityAt: null,
      },
    ]);
  });

  it("answers zeros when there are no prospects", async () => {
    m.execute.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const data = await listPotenciales({ q: "x", tipoProyecto: "oficinas", estado: "seguimiento" });
    expect(data).toEqual({ kpis: { total: 0, enCotizacion: 0, seguimiento: 0, sinActividad: 0 }, rows: [] });
  });
});

describe("createPotencial", () => {
  it("creates the prospect with its estado and tipo, then keeps the contact on the row", async () => {
    m.createProspect.mockResolvedValue({ id: "p1" });
    m.execute.mockResolvedValueOnce([RAW]);
    const row = await createPotencial(
      { name: "Casa Lomas", projectKind: "residencial", contactName: " Ana Pérez ", phone: "55 1234 5678", email: "ANA@Example.com", estado: "propuesta_enviada" },
      "staff-1",
    );
    expect(m.createProspect).toHaveBeenCalledWith(
      { name: "Casa Lomas", stage: "propuesta_enviada", projectKind: "residencial" },
      "staff-1",
    );
    expect(m.set).toHaveBeenCalledWith({
      prospectContactName: "Ana Pérez",
      prospectContactPhone: "+52 55 1234 5678",
      prospectContactEmail: "ana@example.com",
    });
    expect(row.id).toBe("p1");
  });
});

describe("updatePotencial", () => {
  it("sends the project fields to the prospect update and the contact to the row", async () => {
    m.updateProspect.mockResolvedValue({ id: "p1" });
    m.execute.mockResolvedValueOnce([RAW]);
    await updatePotencial("p1", { name: "Casa Lomas II", estado: "seguimiento", phone: null }, "staff-1");
    expect(m.updateProspect).toHaveBeenCalledWith("p1", { name: "Casa Lomas II", stage: "seguimiento" }, "staff-1");
    expect(m.set).toHaveBeenCalledWith({ prospectContactPhone: null });
  });
});
