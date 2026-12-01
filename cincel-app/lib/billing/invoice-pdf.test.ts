// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const listInvoices = vi.hoisted(() => vi.fn());
vi.mock("@/lib/metering/client", () => ({ getMeteringClient: () => ({ listInvoices }) }));

import { fetchInvoicePdf, invoiceFilename, resolveInvoiceUrl } from "./invoice-pdf";

const BASE = "https://billing.example.test";

describe("resolveInvoiceUrl", () => {
  it("keeps links on the service's origin and rejects the rest", () => {
    expect(resolveInvoiceUrl("/files/1.pdf", BASE)).toBe(`${BASE}/files/1.pdf`);
    expect(resolveInvoiceUrl(`${BASE}/files/1.pdf`, BASE)).toBe(`${BASE}/files/1.pdf`);
    expect(resolveInvoiceUrl("https://evil.example.test/1.pdf", BASE)).toBeNull();
    expect(resolveInvoiceUrl("//evil.example.test/1.pdf", BASE)).toBeNull();
  });

  it("makes a safe file name", () => {
    expect(invoiceFilename("A-001/../x")).toBe("factura-A-001_.._x.pdf");
  });
});

describe("fetchInvoicePdf", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("METERING_BASE_URL", BASE);
    vi.stubEnv("METERING_API_TOKEN", "secret-token");
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("finds the invoice on a later page and proxies its PDF with the token", async () => {
    listInvoices
      .mockResolvedValueOnce({ invoices: [{ id: "A", issuedOn: "2026-10-01", totalMxn: 1, status: "pagada", url: null }], nextCursor: "c2" })
      .mockResolvedValueOnce({ invoices: [{ id: "B", issuedOn: "2026-11-01", totalMxn: 1, status: "pagada", url: "/f/b.pdf" }], nextCursor: null });
    fetchMock.mockResolvedValue(new Response(new Uint8Array([1, 2, 3]), { status: 200 }));

    const result = await fetchInvoicePdf("B");

    expect(result).toMatchObject({ ok: true, filename: "factura-B.pdf" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${BASE}/f/b.pdf`);
    expect((init as RequestInit).headers).toMatchObject({ authorization: "Bearer secret-token" });
  });

  it("is not_found for an unknown invoice, one without a PDF or one linking elsewhere", async () => {
    listInvoices.mockResolvedValue({
      invoices: [
        { id: "A", issuedOn: "2026-10-01", totalMxn: 1, status: "pagada", url: null },
        { id: "E", issuedOn: "2026-10-01", totalMxn: 1, status: "pagada", url: "https://evil.example.test/x.pdf" },
      ],
      nextCursor: null,
    });
    expect(await fetchInvoicePdf("Z")).toEqual({ ok: false, reason: "not_found" });
    expect(await fetchInvoicePdf("A")).toEqual({ ok: false, reason: "not_found" });
    expect(await fetchInvoicePdf("E")).toEqual({ ok: false, reason: "not_found" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is unavailable when the service fails", async () => {
    listInvoices.mockResolvedValue({ invoices: [{ id: "B", issuedOn: "2026-11-01", totalMxn: 1, status: "pagada", url: "/f/b.pdf" }], nextCursor: null });
    fetchMock.mockResolvedValue(new Response("no", { status: 500 }));
    expect(await fetchInvoicePdf("B")).toEqual({ ok: false, reason: "unavailable" });
  });

  it("is unavailable when the service is not configured", async () => {
    vi.stubEnv("METERING_BASE_URL", "");
    expect(await fetchInvoicePdf("B")).toEqual({ ok: false, reason: "unavailable" });
  });
});
