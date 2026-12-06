/**
 * GET /api/staff/[id]/photo (redesign BE §7.2): image bytes with `ETag` =
 * sha256, `Cache-Control: private, max-age=86400`, `304` on match; 401
 * without a session, 404 when there is no photo.
 *
 * POST /api/staff/[id]/photo (Talentos v2, #1282): the same upload as
 * `/api/staff/me/photo` for the person's own id or, for another person, a
 * viewer with `canManagePeople`; 403 for anyone else.
 */
import { fileTypeFromBuffer } from "file-type";
import { type NextRequest, NextResponse } from "next/server";

import { canManagePeople } from "@/lib/auth/permissions";
import { getSessionAccess, requireCapabilityUser } from "@/lib/auth/session";
import { db } from "@/lib/db/client";
import { isPhotoMime, MalformedImageError, stripImageMetadata } from "@/lib/profile-photo/strip-metadata";
import {
  ifNoneMatchHits,
  MAX_PHOTO_UPLOAD_BYTES,
  MAX_STORED_PHOTO_BYTES,
  PHOTO_MULTIPART_OVERHEAD_BYTES,
  photoEtag,
  photoSha256,
  photoUploadRateLimiter,
  staffPhotoUrl,
} from "@/lib/profile-photo/upload";
import { findStaffPhoto, upsertStaffPhoto } from "@/lib/repositories/preferences-repository";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CACHE_CONTROL = "private, max-age=86400";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const access = await getSessionAccess();
  if (!access.user) {
    return access.status === "no_system_access"
      ? NextResponse.json({ error: "FORBIDDEN" }, { status: 403 })
      : NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const { id } = await context.params;
  const photo = UUID.test(id) ? await findStaffPhoto(db, id) : null;
  if (!photo) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const etag = photoEtag(photo.sha256);
  const headers = { ETag: etag, "Cache-Control": CACHE_CONTROL, Vary: "Cookie" };
  if (ifNoneMatchHits(request.headers.get("if-none-match"), etag)) {
    return new NextResponse(null, { status: 304, headers });
  }

  const bytes = Buffer.from(photo.bytes);
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      ...headers,
      "Content-Type": photo.mime,
      "Content-Length": String(bytes.byteLength),
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function errorResponse(error: string, status: number, headers?: Record<string, string>): NextResponse {
  return NextResponse.json({ error }, { status, headers });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const access = await getSessionAccess();
  if (!access.user) {
    return access.status === "no_system_access" ? errorResponse("FORBIDDEN", 403) : errorResponse("UNAUTHENTICATED", 401);
  }
  const { id } = await context.params;
  if (!UUID.test(id)) return errorResponse("NOT_FOUND", 404);
  if (id !== access.user.id && !canManagePeople(await requireCapabilityUser())) return errorResponse("FORBIDDEN", 403);

  const limit = photoUploadRateLimiter.hit(access.user.id);
  if (!limit.allowed) {
    return errorResponse("RATE_LIMITED", 429, { "Retry-After": String(limit.retryAfterSeconds) });
  }

  const declaredLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PHOTO_UPLOAD_BYTES + PHOTO_MULTIPART_OVERHEAD_BYTES) {
    return errorResponse("TOO_LARGE", 413);
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return errorResponse("INVALID", 400);
  }
  if (!file || typeof file === "string") return errorResponse("INVALID", 400);
  if (file.size > MAX_PHOTO_UPLOAD_BYTES) return errorResponse("TOO_LARGE", 413);

  const raw = new Uint8Array(await file.arrayBuffer());
  if (raw.byteLength > MAX_PHOTO_UPLOAD_BYTES) return errorResponse("TOO_LARGE", 413);

  // The client's Content-Type is never trusted: magic bytes decide.
  const mime = (await fileTypeFromBuffer(raw))?.mime;
  if (!isPhotoMime(mime)) return errorResponse("INVALID_TYPE", 415);

  let bytes: Buffer;
  try {
    bytes = stripImageMetadata(raw, mime);
  } catch (error) {
    if (error instanceof MalformedImageError) return errorResponse("INVALID_TYPE", 415);
    throw error;
  }
  if (bytes.byteLength > MAX_STORED_PHOTO_BYTES) return errorResponse("TOO_LARGE", 413);

  const sha256 = photoSha256(bytes);
  await upsertStaffPhoto(db, id, { mime, bytes, sha256 });
  return NextResponse.json({ url: staffPhotoUrl(id, sha256) });
}
