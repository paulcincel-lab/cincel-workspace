/**
 * GET /api/proyectos/[id]/cover (#1197, stub; #1207 owns the body): the
 * cached thumbnail of a project's cover photo, served from `drive_thumbs`
 * with `?w=<width>&v=<cover_updated_at>`, never a Drive call per row at
 * render. While it is a stub every request answers 404, so the thumbnail
 * falls back to the project's initials.
 */
import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  await context.params;
  return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
}
