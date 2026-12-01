// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const user = vi.hoisted(() => ({ value: { member: { id: "u1" }, access: "Administrador" } }));
vi.mock("@/lib/auth/session", () => ({ requireCapabilityUser: vi.fn(async () => user.value) }));
vi.mock("@/lib/auth/permissions", () => ({ canViewBilling: (u: { access: string }) => u.access === "Administrador" }));

const metering = vi.hoisted(() => ({
  configured: true,
  getBillingSummary: vi.fn(),
  listInvoices: vi.fn(),
}));
vi.mock("@/lib/metering/client", () => ({
  isMeteringConfigured: () => metering.configured,
  getMeteringClient: () => ({ getBillingSummary: metering.getBillingSummary, listInvoices: metering.listInvoices }),
}));
vi.mock("@/lib/loaders/ajustes-facturacion", () => ({ BILLING_INVOICES_LIMIT: 12 }));
const upsert = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("@/lib/repositories/metering-repository", () => ({ upsertBillingSnapshot: upsert }));

import { refreshBillingAction } from "./billing-actions";

const SUMMARY = { period: { from: "2026-11-01", to: "2026-11-30" }, planName: "Equipo", totalMxn: 10, lineItems: [] };

describe("refreshBillingAction", () => {
  beforeEach(() => {
    user.value = { member: { id: `u-${Math.random()}` }, access: "Administrador" };
    metering.configured = true;
    metering.getBillingSummary.mockReset().mockResolvedValue(SUMMARY);
    metering.listInvoices.mockReset().mockResolvedValue({ invoices: [], nextCursor: null });
    upsert.mockClear();
  });

  it("refreshes the summary and the invoices into the cache", async () => {
    const result = await refreshBillingAction();
    expect(result.ok).toBe(true);
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ status: "ok", payload: { summary: SUMMARY } }));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ payload: { page: { invoices: [], nextCursor: null } } }));
  });

  it("is FORBIDDEN for anyone but an admin", async () => {
    user.value = { member: { id: "u2" }, access: "Colaborador" };
    expect(await refreshBillingAction()).toMatchObject({ ok: false, error: expect.stringContaining("FORBIDDEN") });
    expect(metering.getBillingSummary).not.toHaveBeenCalled();
  });

  it("is DISABLED while the service is not configured", async () => {
    metering.configured = false;
    expect(await refreshBillingAction()).toEqual({ ok: false, error: "DISABLED" });
  });

  it("allows one refresh a minute per person", async () => {
    expect((await refreshBillingAction()).ok).toBe(true);
    expect(await refreshBillingAction()).toEqual({ ok: false, error: "RATE_LIMITED" });
  });

  it("keeps the cache and says so when the service fails", async () => {
    metering.getBillingSummary.mockRejectedValue(new Error("down"));
    expect(await refreshBillingAction()).toEqual({ ok: false, error: "BILLING_UNAVAILABLE" });
    expect(upsert).not.toHaveBeenCalled();
  });
});
