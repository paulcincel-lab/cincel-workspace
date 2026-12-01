// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const refreshBillingAction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/billing-actions", () => ({ refreshBillingAction }));
vi.mock("@/lib/actions/page-data/ajustes-actions", () => ({ getAjustesFacturacionPageData: vi.fn() }));
vi.mock("@/components/widgets/charts/lazy", () => ({
  LazyBarSeriesChart: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} />,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import {
  FacturacionCostoDia,
  FacturacionDesglose,
  FacturacionEstado,
  FacturacionFacturas,
  FacturacionKpis,
  FacturacionPago,
  invoicePdfHref,
} from "@/components/ajustes/FacturacionSections";
import { FacturacionClient, NOT_CONFIGURED_TITLE } from "@/components/ajustes/FacturacionClient";
import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import type { AjustesFacturacionPageData } from "@/lib/types/billing";

const DATA: AjustesFacturacionPageData = {
  connection: "connected",
  fetchedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
  period: { from: "2026-11-01", to: "2026-11-30" },
  planName: "Equipo",
  costToDateMxn: 1200,
  projectionMxn: 3600,
  nextChargeOn: "2026-12-01",
  daily: [{ day: "2026-11-01", costMxn: 40 }],
  lines: [{ label: "Asistente (tokens)", quantity: 4, unitPriceMxn: 10, amountMxn: 40 }],
  totalMxn: 1200,
  invoices: [
    { id: "F-1", issuedOn: "2026-10-31", totalMxn: 900, status: "vencida", hasPdf: true },
    { id: "F-2", issuedOn: "2026-09-30", totalMxn: 800, status: "pagada", hasPdf: false },
  ],
  portalUrl: "https://billing.example.test/portal",
};

function renderPage(data: AjustesFacturacionPageData) {
  const client = createTestQueryClient();
  client.setQueryData(qk.ajustes.page("facturacion"), data);
  return renderWithQueryClient(
    <FacturacionClient>
      <FacturacionEstado />
      <FacturacionKpis />
      <FacturacionCostoDia />
      <FacturacionDesglose />
      <FacturacionFacturas />
      <FacturacionPago />
    </FacturacionClient>,
    { client },
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Ajustes › Facturación", () => {
  it("shows the heading, the connection and the KPIs in MXN", () => {
    renderPage(DATA);
    expect(screen.getByText("Solo administradores")).toBeTruthy();
    expect(screen.getByText("Conectado")).toBeTruthy();
    expect(screen.getByText("Equipo")).toBeTruthy();
    expect(screen.getAllByText("$1,200.00").length).toBeGreaterThan(0);
    expect(screen.getByText("$3,600.00")).toBeTruthy();
    expect(screen.getByText("1 dic")).toBeTruthy();
    expect(screen.getByText("hace 4 min")).toBeTruthy();
  });

  it("lists the invoices with a PDF link only when the service has one", () => {
    renderPage(DATA);
    expect(screen.getByText("Vencida")).toBeTruthy();
    expect(screen.getByText("Pagada")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Descargar PDF de la factura F-1" });
    expect(link.getAttribute("href")).toBe(invoicePdfHref("F-1"));
    expect(screen.queryByRole("link", { name: /F-2/ })).toBeNull();
  });

  it("links to the service for the payment method without storing card data", () => {
    renderPage(DATA);
    expect(screen.getByRole("link", { name: /Administrar en el servicio de facturación/ }).getAttribute("href")).toBe(
      "https://billing.example.test/portal",
    );
  });

  it("shows the last snapshot with the offline notice and retries", async () => {
    refreshBillingAction.mockResolvedValue({ ok: true, data: { refreshedAt: new Date().toISOString() } });
    renderPage({ ...DATA, connection: "offline" });
    expect(screen.getAllByText("Sin conexión").length).toBeGreaterThan(0);
    expect(screen.getByText(/No pudimos conectar con el servicio de facturación\. Mostramos los últimos datos guardados \(hace 4 min\)\./)).toBeTruthy();
    expect(screen.getAllByText("$1,200.00").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(refreshBillingAction).toHaveBeenCalledTimes(1));
  });

  it("shows only a not-configured notice while the service is unset", () => {
    renderPage({ ...DATA, connection: "unconfigured", fetchedAt: null, invoices: [], lines: [], daily: [] });
    expect(screen.getByText(NOT_CONFIGURED_TITLE)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Actualizar" })).toBeNull();
    expect(screen.queryByText("Facturas")).toBeNull();
  });
});
