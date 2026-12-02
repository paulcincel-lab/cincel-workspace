/**
 * GET /api/proyectos/[id]/cover?w=128|256|640&v=<cover_updated_at> (#1207): the
 * cached thumbnail of a project's cover photo, never a Drive call per row at
 * render. The cover is the photo staff set, else the newest "Fotos de obra"
 * photo. `v` only versions the URL, so the answer is `immutable` with an ETag.
 *   - no staff session                                  -> 401
 *   - no access to projects, unknown project, no photo  -> 404 (the UI shows initials)
 *   - `photo=<drive_files row>` serves that "Fotos de obra" photo instead of the
 *     cover, only when it belongs to the project; any other photo -> 404
 *   - width other than 128, 256 or 640                  -> 400
 *   - Drive or image failure                            -> 502
 */
import { NextResponse, type NextRequest } from "next/server";

import { resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { coverThumbResponse } from "@/lib/proyectos-v2/cover";
import { loadProjectCoverThumb, loadProjectPhotoThumb } from "@/lib/proyectos-v2/cover-app";
import { isCoverWidth } from "@/lib/proyectos-v2/cover-url";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }): Promise<Response> {
  let caller;
  try {
    caller = await requireCapabilityUser();
  } catch {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const { id } = await context.params;
  if (!resolveProjectsCapabilities(caller).canViewProjects) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: NO_STORE });
  }

  const width = Number(request.nextUrl.searchParams.get("w") ?? "256");
  if (!isCoverWidth(width)) return NextResponse.json({ error: "invalid_width" }, { status: 400, headers: NO_STORE });

  try {
    const photo = request.nextUrl.searchParams.get("photo");
    const thumb = photo ? await loadProjectPhotoThumb(id, photo, width) : await loadProjectCoverThumb(id, width);
    if (!thumb) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: NO_STORE });
    return coverThumbResponse(thumb, request.headers.get("if-none-match"));
  } catch (error) {
    console.error("[cover] thumbnail failed", error);
    return NextResponse.json({ error: "drive_error" }, { status: 502, headers: NO_STORE });
  }
}
