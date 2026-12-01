/**
 * GET /api/facturacion/facturas/[id]/pdf (#1188): the PDF of an invoice,
 * proxied from the billing service for a viewer with `canViewBilling`.
 * 401 without a session, 403 for anyone else, 404 for an unknown invoice and
 * 502 when the service does not answer. The service token and URL never leave
 * the server.
 */
import { NextResponse, type NextRequest } from "next/server";

import { canViewBilling } from "@/lib/auth/permissions";
import { getSessionAccess, requireCapabilityUser } from "@/lib/auth/session";
import { fetchInvoicePdf } from "@/lib/billing/invoice-pdf";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const access = await getSessionAccess();
  if (!access.user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401, headers: NO_STORE });
  }
  const user = await requireCapabilityUser();
  if (!canViewBilling(user)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403, headers: NO_STORE });
  }

  const { id } = await context.params;
  if (!id || id.length > 200) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: NO_STORE });

  const pdf = await fetchInvoicePdf(id);
  if (!pdf.ok) {
    return pdf.reason === "not_found"
      ? NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: NO_STORE })
      : NextResponse.json({ error: "BILLING_UNAVAILABLE" }, { status: 502, headers: NO_STORE });
  }
  return new NextResponse(pdf.body, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(pdf.body.byteLength),
      "Content-Disposition": `inline; filename="${pdf.filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
