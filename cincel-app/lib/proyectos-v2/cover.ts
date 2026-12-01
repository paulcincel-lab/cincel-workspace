import { createHash } from "node:crypto";

import { isDriveNotFound, type DriveAdmin, type DriveFile } from "@/lib/google/drive-admin";

import type { CoverWidth } from "./cover-url";

/**
 * The cover of a project and its cached thumbnails (plan P6, #1207). No
 * `server-only` and every dependency is passed in, so the logic is testable
 * without a database, Google or sharp; `cover-app.ts` wires the real ones.
 *
 * Resolution: the photo staff set (`cover_drive_file_id`), else the newest
 * photo of "Fotos de obra", else nothing (the UI shows initials). Thumbnails
 * are resized once into `drive_thumbs`; a warm request never calls Drive.
 */

export type CoverProject = { coverDriveFileId: string | null; photosFolderId: string | null };

/** The trimmed cover id, or null while none is set (the portal reads only this: it never falls back). */
export function normalizeCoverFileId(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export const FALLBACK_TTL_MS = 5 * 60_000;

export type CoverResolverDeps = {
  /** The service-account Drive client; null when it isn't configured. */
  getDrive: () => Pick<DriveAdmin, "list"> | null;
  now?: () => number;
};

export type CoverResolver = {
  /** Set cover, else the newest "Fotos de obra" photo, else null. */
  resolve(projectId: string, project: CoverProject): Promise<string | null>;
  clearCache(): void;
};

/**
 * The newest-photo fallback needs one Drive listing, so it is remembered per
 * project and folder for a few minutes (a "none" answer too); a set cover
 * never touches Drive.
 */
export function createCoverResolver(deps: CoverResolverDeps): CoverResolver {
  const now = deps.now ?? Date.now;
  const cache = new Map<string, { expiresAt: number; fileId: string | null }>();

  async function newestPhoto(folderId: string): Promise<string | null> {
    const drive = deps.getDrive();
    if (!drive) return null;
    try {
      const result = await drive.list({
        parentId: folderId,
        q: "mimeType contains 'image/'",
        orderBy: "createdTime desc",
        pageSize: 1,
        fields: "id,name,mimeType,createdTime",
      });
      return result.files[0]?.id ?? null;
    } catch (error) {
      if (isDriveNotFound(error)) return null;
      throw error;
    }
  }

  return {
    async resolve(projectId, project) {
      const set = normalizeCoverFileId(project.coverDriveFileId);
      if (set) return set;
      const folderId = normalizeCoverFileId(project.photosFolderId);
      if (!folderId) return null;
      const key = `${projectId}:${folderId}`;
      const hit = cache.get(key);
      if (hit && hit.expiresAt > now()) return hit.fileId;
      const fileId = await newestPhoto(folderId);
      cache.set(key, { expiresAt: now() + FALLBACK_TTL_MS, fileId });
      return fileId;
    },
    clearCache: () => cache.clear(),
  };
}

export type StoredThumb = { bytes: Uint8Array; contentType: string; etag: string };

export type CoverThumbDeps = {
  getStored(driveFileId: string, width: number): Promise<StoredThumb | null>;
  putStored(driveFileId: string, width: number, thumb: StoredThumb): Promise<void>;
  /** The original image bytes from Drive; null when the file is gone. */
  fetchOriginal(driveFileId: string): Promise<{ bytes: Uint8Array; contentType: string } | null>;
  /** Resizes to `width` pixels wide (never enlarging) and re-encodes; null when the bytes are not an image. */
  resize(bytes: Uint8Array, width: number): Promise<{ bytes: Uint8Array; contentType: string } | null>;
};

export function thumbEtag(bytes: Uint8Array): string {
  return `"${createHash("sha1").update(bytes).digest("hex")}"`;
}

/** The cached thumbnail, built from Drive and stored once on a miss; null when there is nothing to show. */
export async function getCoverThumb(
  driveFileId: string,
  width: CoverWidth,
  deps: CoverThumbDeps,
): Promise<StoredThumb | null> {
  const stored = await deps.getStored(driveFileId, width);
  if (stored) return stored;

  const original = await deps.fetchOriginal(driveFileId);
  if (!original || !original.contentType.startsWith("image/")) return null;
  const resized = await deps.resize(original.bytes, width);
  if (!resized) return null;

  const thumb: StoredThumb = { ...resized, etag: thumbEtag(resized.bytes) };
  await deps.putStored(driveFileId, width, thumb);
  return thumb;
}

/** Does the request's `If-None-Match` name this ETag (or `*`)? */
export function etagMatches(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === "*") return true;
  const bare = (value: string) => value.trim().replace(/^W\//, "");
  return ifNoneMatch.split(",").some((candidate) => bare(candidate) === etag);
}

export const COVER_CACHE_CONTROL = "private, max-age=31536000, immutable";

/** 200 with the image, or 304 when the browser already holds it. */
export function coverThumbResponse(thumb: StoredThumb, ifNoneMatch: string | null): Response {
  const headers = { ETag: thumb.etag, "Cache-Control": COVER_CACHE_CONTROL };
  if (etagMatches(ifNoneMatch, thumb.etag)) return new Response(null, { status: 304, headers });
  const body = new Uint8Array(thumb.bytes).buffer as ArrayBuffer;
  return new Response(body, { status: 200, headers: { ...headers, "Content-Type": thumb.contentType } });
}

export type CoverFileCheckDeps = {
  getDrive: () => Pick<DriveAdmin, "get"> | null;
  /** Throws when `folderId` is neither the project folder nor under it (StaffFolderNotFoundError). */
  breadcrumbs(folderId: string, rootFolderId: string): Promise<unknown>;
};

/**
 * Is `driveFileId` a live image inside the project's Drive folder (internal
 * folders and "02 Cliente" alike)? False for anything else, including a
 * project whose folder is not created yet.
 */
export async function isProjectCoverFile(
  driveFileId: string,
  projectFolderId: string | null,
  deps: CoverFileCheckDeps,
): Promise<boolean> {
  if (!projectFolderId) return false;
  const drive = deps.getDrive();
  if (!drive) return false;
  let file: DriveFile;
  try {
    file = await drive.get(driveFileId, "id,name,mimeType,parents,trashed");
  } catch (error) {
    if (isDriveNotFound(error)) return false;
    throw error;
  }
  if (file.trashed === true || !file.mimeType.startsWith("image/")) return false;
  const parent = file.parents?.[0];
  if (!parent) return false;
  try {
    await deps.breadcrumbs(parent, projectFolderId);
    return true;
  } catch (error) {
    if (error instanceof Error && error.name === "StaffFolderNotFoundError") return false;
    throw error;
  }
}
