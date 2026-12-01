// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  access: "Administrador",
  pdf: { ok: true, body: new Uint8Array([37, 80, 68, 70]).buffer, filename: "factura-A.pdf" } as
    | { ok: true; body: ArrayBuffer; filename: string }
    | { ok: false; reason: "not_found" | "unavailable" },
}));
vi.mock("@/lib/auth/session", () => ({
  getSessionAccess: vi.fn(async () => ({ user: state.user, status: state.user ? "active" : "guest" })),
  requireCapabilityUser: vi.fn(async () => ({ member: { id: "u1" }, access: state.access })),
}));
vi.mock("@/lib/auth/permissions", () => ({ canViewBilling: (user: { access: string }) => user.access === "Administrador" }));
const fetchInvoicePdf = vi.hoisted(() => vi.fn());
vi.mock("@/lib/billing/invoice-pdf", () => ({ fetchInvoicePdf }));

import { GET } from "./route";

const call = (id: string) => GET(new Request("http://x") as never, { params: Promise.resolve({ id }) });

describe("GET /api/facturacion/facturas/[id]/pdf", () => {
  beforeEach(() => {
    state.user = { id: "u1" };
    state.access = "Administrador";
    state.pdf = { ok: true, body: new Uint8Array([37, 80, 68, 70]).buffer, filename: "factura-A.pdf" };
    fetchInvoicePdf.mockImplementation(async () => state.pdf);
    fetchInvoicePdf.mockClear();
  });

  it("401 without a session", async () => {
    state.user = null;
    expect((await call("A")).status).toBe(401);
    expect(fetchInvoicePdf).not.toHaveBeenCalled();
  });

  it("403 for anyone who is not an admin, without calling the service", async () => {
    state.access = "Colaborador";
    expect((await call("A")).status).toBe(403);
    expect(fetchInvoicePdf).not.toHaveBeenCalled();
  });

  it("serves the PDF privately to an admin", async () => {
    const res = await call("A");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(res.headers.get("content-disposition")).toContain("factura-A.pdf");
  });

  it("404 for an unknown invoice and 502 when the service is down, with no service details", async () => {
    state.pdf = { ok: false, reason: "not_found" };
    expect((await call("Z")).status).toBe(404);
    state.pdf = { ok: false, reason: "unavailable" };
    const res = await call("A");
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).toBe('{"error":"BILLING_UNAVAILABLE"}');
  });
});
