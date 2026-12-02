import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";
import sharp from "sharp";

import { db } from "@/lib/db/client";
import { driveFiles, driveThumbs, projects } from "@/lib/db/schema";
import { createDriveAdmin, DRIVE_SCOPE, isDriveNotFound, type DriveAdmin } from "@/lib/google/drive-admin";
import { getServiceAccountTokenSource } from "@/lib/google/service-account";
import { staffProjectAncestry } from "@/lib/google/staff-files-app";

import {
  createCoverResolver,
  getCoverThumb,
  isProjectCoverFile,
  type CoverProject,
  type CoverThumbDeps,
} from "./cover";
import type { CoverWidth } from "./cover-url";

/** App side of the project cover (#1207): database, service account Drive and sharp. */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Originals above this size are not worth resizing for a thumbnail. */
const MAX_ORIGINAL_BYTES = 40 * 1024 * 1024;

let serviceAccountDrive: DriveAdmin | null | undefined;

function getServiceAccountDrive(): DriveAdmin | null {
  if (serviceAccountDrive === undefined) {
    const getAccessToken = getServiceAccountTokenSource([DRIVE_SCOPE]);
    serviceAccountDrive = getAccessToken ? createDriveAdmin({ getAccessToken }) : null;
  }
  return serviceAccountDrive;
}

export const coverResolver = createCoverResolver({ getDrive: getServiceAccountDrive });

/** The project's cover columns, or null when it doesn't exist or is deleted. */
export async function getCoverProject(projectId: string): Promise<CoverProject | null> {
  if (!UUID_RE.test(projectId)) return null;
  const [row] = await db
    .select({ coverDriveFileId: projects.coverDriveFileId, photosFolderId: projects.photosFolderId })
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
    .limit(1);
  return row ?? null;
}

async function readBody(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array | null> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

const thumbDeps: CoverThumbDeps = {
  async getStored(driveFileId, width) {
    const [row] = await db
      .select({ bytes: driveThumbs.bytes, contentType: driveThumbs.contentType, etag: driveThumbs.etag })
      .from(driveThumbs)
      .where(and(eq(driveThumbs.driveFileId, driveFileId), eq(driveThumbs.width, width)))
      .limit(1);
    return row ?? null;
  },
  async putStored(driveFileId, width, thumb) {
    await db
      .insert(driveThumbs)
      .values({ driveFileId, width, contentType: thumb.contentType, bytes: Buffer.from(thumb.bytes), etag: thumb.etag })
      .onConflictDoUpdate({
        target: [driveThumbs.driveFileId, driveThumbs.width],
        set: { contentType: thumb.contentType, bytes: Buffer.from(thumb.bytes), etag: thumb.etag, fetchedAt: new Date() },
      });
  },
  async fetchOriginal(driveFileId) {
    const drive = getServiceAccountDrive();
    if (!drive) return null;
    try {
      const media = await drive.getMedia(driveFileId);
      if (!media.contentType.startsWith("image/")) {
        await media.body.cancel().catch(() => undefined);
        return null;
      }
      const bytes = await readBody(media.body, MAX_ORIGINAL_BYTES);
      return bytes ? { bytes, contentType: media.contentType } : null;
    } catch (error) {
      if (isDriveNotFound(error)) return null;
      throw error;
    }
  },
  async resize(bytes, width) {
    try {
      const out = await sharp(bytes).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
      return { bytes: out, contentType: "image/webp" };
    } catch {
      return null;
    }
  },
};

/** The cached thumbnail of a project's cover at `width`, or null for initials. */
export async function loadProjectCoverThumb(projectId: string, width: CoverWidth) {
  const project = await getCoverProject(projectId);
  if (!project) return null;
  const fileId = await coverResolver.resolve(projectId, project);
  if (!fileId) return null;
  return getCoverThumb(fileId, width, thumbDeps);
}

/**
 * The cached thumbnail of one "Fotos de obra" photo, named by its `drive_files`
 * row. Only a photo that is an image inside this project's photos folder
 * counts (the same rule `loadObraPhotos` lists by); anything else is null.
 */
export async function loadProjectPhotoThumb(projectId: string, photoRowId: string, width: CoverWidth) {
  if (!UUID_RE.test(projectId) || !UUID_RE.test(photoRowId)) return null;
  const [row] = await db
    .select({ googleFileId: driveFiles.googleFileId })
    .from(projects)
    .innerJoin(
      driveFiles,
      and(eq(driveFiles.parentFolderId, projects.photosFolderId), sql`${driveFiles.mimeType} like 'image/%'`),
    )
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt), eq(driveFiles.id, photoRowId)))
    .limit(1);
  if (!row) return null;
  return getCoverThumb(row.googleFileId, width, thumbDeps);
}

/** Is the file a live image inside the project's Drive folder? */
export async function isFileInProjectFolders(projectId: string, driveFileId: string): Promise<boolean> {
  const [row] = await db
    .select({ folderId: projects.driveFolderId })
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
    .limit(1);
  return isProjectCoverFile(driveFileId, row?.folderId ?? null, {
    getDrive: getServiceAccountDrive,
    breadcrumbs: (folderId, rootFolderId) => staffProjectAncestry.breadcrumbs(folderId, rootFolderId),
  });
}
