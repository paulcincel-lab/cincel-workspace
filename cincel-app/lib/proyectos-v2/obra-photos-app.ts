import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { driveFiles, projects } from "@/lib/db/schema";
import { createDriveAdmin, DRIVE_SCOPE, type DriveAdmin } from "@/lib/google/drive-admin";
import { getServiceAccountTokenSource } from "@/lib/google/service-account";
import { recordChange } from "@/lib/repositories/history-repository";
import type { ObraPhoto } from "@/lib/types/proyectos-v2";

import { coverResolver } from "./cover-app";
import { projectCoverUrl } from "./cover-url";
import { OBRA_PHOTO_ERRORS, uploadObraPhotoToDrive } from "./obra-photos";
import { sanitizeObraPhoto } from "./obra-photos-sanitize";

/** App side of the Fotos de obra upload (#1214): database, service account Drive and sharp. */

let drive: DriveAdmin | null | undefined;

function getDrive(): DriveAdmin | null {
  if (drive === undefined) {
    const getAccessToken = getServiceAccountTokenSource([DRIVE_SCOPE]);
    drive = getAccessToken ? createDriveAdmin({ getAccessToken }) : null;
  }
  return drive;
}

/** Uploads one photo for a project the caller may edit, caches it and records the event. */
export async function uploadObraPhotoForProject(
  actorId: string,
  projectId: string,
  file: { name: string; type: string; bytes: Uint8Array },
): Promise<ObraPhoto> {
  const [project] = await db
    .select({
      internalFolderId: projects.driveInternalFolderId,
      photosFolderId: projects.photosFolderId,
      coverDriveFileId: projects.coverDriveFileId,
    })
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
    .limit(1);
  if (!project) throw new Error(OBRA_PHOTO_ERRORS.notFound);
  if (!project.internalFolderId) throw new Error(OBRA_PHOTO_ERRORS.driveNotReady);
  const admin = getDrive();
  if (!admin) throw new Error(OBRA_PHOTO_ERRORS.driveUnavailable);

  const { file: uploaded, name } = await uploadObraPhotoToDrive(
    { internalFolderId: project.internalFolderId, photosFolderId: project.photosFolderId },
    file,
    {
      drive: admin,
      sanitize: sanitizeObraPhoto,
      async savePhotosFolderId(folderId) {
        await db.update(projects).set({ photosFolderId: folderId, updatedAt: new Date() }).where(eq(projects.id, projectId));
      },
    },
  );

  const now = new Date();
  const size = uploaded.size === undefined ? null : Number(uploaded.size);
  await db.transaction(async (tx) => {
    const cached = {
      fileName: uploaded.name,
      mimeType: uploaded.mimeType,
      iconLink: uploaded.iconLink ?? null,
      thumbnailLink: uploaded.thumbnailLink ?? null,
      webViewLink: uploaded.webViewLink ?? null,
      sizeBytes: Number.isFinite(size) ? size : null,
      syncedAt: now,
      updatedAt: now,
    };
    await tx
      .insert(driveFiles)
      .values({ googleFileId: uploaded.id, ...cached })
      .onConflictDoUpdate({ target: driveFiles.googleFileId, set: cached });
    // The newest photo is the cover while none is set, so its URL changes too.
    if (!project.coverDriveFileId?.trim()) {
      await tx.update(projects).set({ coverUpdatedAt: now, updatedAt: now }).where(eq(projects.id, projectId));
    }
    await recordChange(
      { entity: "project", entityId: projectId, actorId, field: "fotoObra", before: null, after: name },
      tx,
    );
  });
  // The "newest photo" answer is remembered for a few minutes; this one changes it.
  coverResolver.clearCache();

  return {
    driveFileId: uploaded.id,
    name,
    url: projectCoverUrl(projectId, now, 256),
    takenAt: uploaded.createdTime ?? now.toISOString(),
    isCover: project.coverDriveFileId?.trim() === uploaded.id,
  };
}
