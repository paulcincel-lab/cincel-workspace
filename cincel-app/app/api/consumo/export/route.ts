/**
 * GET /api/consumo/export?periodo=…&desde=…&hasta=…&persona=…&funcion=…&modelo=…
 * (#1189): the usage of the filtered period as CSV, one row per day, person,
 * function and model. Admin only: 401 without a session, 403 without
 * `canViewUsage`. `text/csv; charset=utf-8` with a BOM, file
 * `consumo-<desde>_<hasta>.csv`, formula-leading cells escaped. Cost is an
 * estimate from the service's unit prices.
 */
import { NextResponse, type NextRequest } from "next/server";

import { canViewUsage } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { USAGE_FEATURE_LABEL } from "@/lib/metering/types";
import { parseConsumoFilters } from "@/lib/metering/usage-report";
import { listStaffLabels, listUsageForExport } from "@/lib/repositories/usage-report-repository";
import { localDate } from "@/lib/time-tracking/local-time";
import { buildCsv } from "@/lib/utils/export-service";

const CONSUMO_CSV_COLUMNS = [
  "fecha",
  "persona",
  "funcion",
  "modelo",
  "tokens_entrada",
  "tokens_salida",
  "costo_estimado_mxn",
];

export async function GET(request: NextRequest): Promise<NextResponse> {
  let user;
  try {
    user = await requireCapabilityUser();
  } catch {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  if (!canViewUsage(user)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  const filters = parseConsumoFilters(request.nextUrl.searchParams, localDate(new Date()));
  const rows = await listUsageForExport({
    from: filters.from,
    to: filters.to,
    staffId: filters.staffId,
    feature: filters.feature,
    model: filters.model,
  });
  const labels = new Map(
    (await listStaffLabels([...new Set(rows.flatMap((r) => (r.staffId ? [r.staffId] : [])))])).map((s) => [s.id, s.name]),
  );
  const csv = buildCsv(
    CONSUMO_CSV_COLUMNS,
    rows.map((r) => [
      r.day ?? "",
      r.staffId ? (labels.get(r.staffId) ?? "Persona eliminada") : "",
      r.feature ? USAGE_FEATURE_LABEL[r.feature] : "",
      r.model ?? "",
      r.inputTokens,
      r.outputTokens,
      r.costMxn.toFixed(2),
    ]),
  );
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="consumo-${filters.from}_${filters.to}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
