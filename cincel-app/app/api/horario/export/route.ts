/**
 * GET /api/horario/export?week=YYYY-MM-DD (redesign BE §7.7): the payroll CSV
 * of one week for `canViewTeamHours` (401 without a session, 403 otherwise,
 * 400 `INVALID` unless `week` is a Monday; `?vista=ubicaciones&from&to` returns the location
 * report CSV instead). `text/csv; charset=utf-8` with a
 * BOM, file `horario-<week>.csv`, formula-leading cells escaped, days before
 * `requiredFrom` excluded and counted in `X-Cincel-Trial-Days`.
 */
import { NextResponse, type NextRequest } from "next/server";

import { canViewTeamHours } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { loadLocationReportCsv } from "@/lib/loaders/ubicaciones";
import { LocationReportFiltersSchema } from "@/lib/time-tracking/location-report";
import { teamHoursCsv } from "@/lib/time-tracking/report";
import { getTimeTrackingSettings } from "@/lib/time-tracking/settings";
import { TeamHoursInputSchema } from "@/lib/validation/redesign";

export async function GET(request: NextRequest): Promise<NextResponse> {
  let user;
  try {
    user = await requireCapabilityUser();
  } catch {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }
  if (!canViewTeamHours(user)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }

  // `?vista=ubicaciones`: the Personas › Ubicaciones report, one line per segment (#1193).
  if (request.nextUrl.searchParams.get("vista") === "ubicaciones") {
    const q = request.nextUrl.searchParams;
    const filters = LocationReportFiltersSchema.safeParse({
      from: q.get("from") ?? "",
      to: q.get("to") ?? "",
      staffId: q.get("staffId") || null,
      areaId: q.get("areaId") || null,
      kind: q.get("kind") || null,
    });
    if (!filters.success) return NextResponse.json({ error: "INVALID" }, { status: 400 });
    const csv = await loadLocationReportCsv(user, filters.data);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="ubicaciones-${filters.data.from}-${filters.data.to}.csv"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const parsed = TeamHoursInputSchema.safeParse({ weekStart: request.nextUrl.searchParams.get("week") ?? "" });
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID" }, { status: 400 });
  }
  const week = parsed.data.weekStart;

  const { csv, trialDays } = await teamHoursCsv(db, week, await getTimeTrackingSettings());
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="horario-${week}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Cincel-Trial-Days": String(trialDays),
    },
  });
}
