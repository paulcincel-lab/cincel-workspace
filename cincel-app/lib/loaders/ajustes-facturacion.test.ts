// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/permissions", () => ({ canViewBilling: (u: { access: string }) => u.access === "Administrador" }));

const metering = vi.hoisted(() => ({
  configured: true,
  reader: {
    getBillingSummary: vi.fn(),
    listInvoices: vi.fn(),
    getUsage: vi.fn(),
  },
}));
vi.mock("@/lib/metering/client", () => ({
  isMeteringConfigured: () => metering.configured,
  getMeteringReader: () => metering.reader,
}));

import { billingPortalUrl, loadAjustesFacturacion } from "./ajustes-facturacion";

const ADMIN = { access: "Administrador" } as unknown as AuthenticatedUser;
const OTHER = { access: "Colaborador" } as unknown as AuthenticatedUser;
const NOW = new Date("2026-11-10T18:00:00Z");

describe("loadAjustesFacturacion", () => {
  beforeEach(() => {
    metering.configured = true;
    metering.reader.getBillingSummary.mockReset().mockResolvedValue({
      status: "ok",
      fetchedAt: "2026-11-10T17:56:00Z",
      data: {
        period: { from: "2026-11-01", to: "2026-11-30" },
        planName: "Equipo",
        totalMxn: 100,
        lineItems: [{ label: "Asistente (tokens)", quantity: 4, amountMxn: 40 }],
      },
    });
    metering.reader.listInvoices.mockReset().mockResolvedValue({
      status: "ok",
      fetchedAt: "2026-11-10T17:56:00Z",
      data: {
        invoices: [{ id: "F-1", issuedOn: "2026-10-31", totalMxn: 90, status: "vencida", url: "https://svc.example.test/secret.pdf" }],
        nextCursor: null,
      },
    });
    metering.reader.getUsage.mockReset().mockResolvedValue({
      status: "ok",
      fetchedAt: null,
      data: [{ day: "2026-11-02", staffId: null, feature: null, model: null, inputTokens: 1, outputTokens: 1, costMxn: 5 }],
    });
  });

  it("is FORBIDDEN without canViewBilling", async () => {
    await expect(loadAjustesFacturacion(OTHER, NOW)).rejects.toThrow("FORBIDDEN");
    expect(metering.reader.getBillingSummary).not.toHaveBeenCalled();
  });

  it("builds the KPIs, the daily cost, the breakdown and the invoices", async () => {
    const data = await loadAjustesFacturacion(ADMIN, NOW);
    expect(data.connection).toBe("connected");
    expect(data.planName).toBe("Equipo");
    expect(data.costToDateMxn).toBe(100);
    expect(data.projectionMxn).toBeCloseTo(300);
    expect(data.nextChargeOn).toBe("2026-12-01");
    expect(data.daily).toHaveLength(10);
    expect(data.daily[1]).toEqual({ day: "2026-11-02", costMxn: 5 });
    expect(data.lines).toEqual([{ label: "Asistente (tokens)", quantity: 4, unitPriceMxn: 10, amountMxn: 40 }]);
    expect(data.invoices).toEqual([{ id: "F-1", issuedOn: "2026-10-31", totalMxn: 90, status: "vencida", hasPdf: true }]);
  });

  it("never carries the invoice links of the service", async () => {
    expect(JSON.stringify(await loadAjustesFacturacion(ADMIN, NOW))).not.toContain("svc.example.test");
  });

  it("reports offline with the last snapshot when the answer is stale", async () => {
    metering.reader.getBillingSummary.mockResolvedValueOnce({
      status: "stale",
      fetchedAt: "2026-11-10T16:00:00Z",
      data: { period: { from: "2026-11-01", to: "2026-11-30" }, planName: "Equipo", totalMxn: 80, lineItems: [] },
    });
    const data = await loadAjustesFacturacion(ADMIN, NOW);
    expect(data.connection).toBe("offline");
    expect(data.fetchedAt).toBe("2026-11-10T16:00:00Z");
    expect(data.costToDateMxn).toBe(80);
  });

  it("reports not configured without calling the service", async () => {
    metering.configured = false;
    const data = await loadAjustesFacturacion(ADMIN, NOW);
    expect(data.connection).toBe("unconfigured");
    expect(data.invoices).toEqual([]);
    expect(metering.reader.getBillingSummary).not.toHaveBeenCalled();
  });
});

describe("billingPortalUrl", () => {
  it("accepts only an https URL", () => {
    expect(billingPortalUrl({ BILLING_PORTAL_URL: "https://billing.example.test/portal" })).toBe("https://billing.example.test/portal");
    expect(billingPortalUrl({ BILLING_PORTAL_URL: "http://billing.example.test" })).toBeNull();
    expect(billingPortalUrl({ BILLING_PORTAL_URL: "javascript:alert(1)" })).toBeNull();
    expect(billingPortalUrl({})).toBeNull();
  });
});
