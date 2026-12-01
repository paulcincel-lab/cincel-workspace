"use server";

import { toActionResult } from "@/lib/actions/action-result";
import { resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { createRateLimiter } from "@/lib/auth/rate-limit";
import { requireCapabilityUser } from "@/lib/auth/session";
import { OBRA_PHOTO_ERRORS, obraPhotoFileError } from "@/lib/proyectos-v2/obra-photos";
import { uploadObraPhotoForProject } from "@/lib/proyectos-v2/obra-photos-app";
import type { ObraPhoto } from "@/lib/types/proyectos-v2";
import type { ActionResult } from "@/lib/types/schedule";
import { UploadObraPhotoFieldsSchema } from "@/lib/validation/proyectos-v2";

/** 60 photos an hour per person: a site visit uploads many at once. */
const uploadLimiter = createRateLimiter({ limit: 60, windowMs: 60 * 60 * 1000 });

/**
 * Uploads one photo to the "Fotos de obra" subfolder of the project's
 * internal Drive folder (created on demand), plan P7. `form` carries
 * `projectId` and the image `file`: JPG, PNG or HEIC up to 10 MB, location
 * metadata removed, `drive_files` cache updated and a history event recorded.
 * `canEditProjectGeneral`. Errors: FORBIDDEN, INVALID, NOT_FOUND, or Spanish
 * copy for the file and for Drive.
 */
export async function uploadObraPhotoAction(form: FormData): Promise<ActionResult<ObraPhoto>> {
  return toActionResult(async () => {
    const user = await requireCapabilityUser();
    if (!resolveProjectsCapabilities(user).canEditProjectGeneral) throw new Error(OBRA_PHOTO_ERRORS.forbidden);

    const fields = UploadObraPhotoFieldsSchema.safeParse({ projectId: form.get("projectId") });
    if (!fields.success) throw new Error(OBRA_PHOTO_ERRORS.invalid);
    const file = form.get("file");
    if (!file || typeof file === "string") throw new Error(OBRA_PHOTO_ERRORS.malformed);
    const problem = obraPhotoFileError(file);
    if (problem) throw new Error(problem);

    if (!uploadLimiter.hit(user.member.id).allowed) throw new Error(OBRA_PHOTO_ERRORS.rateLimited);

    return uploadObraPhotoForProject(user.member.id, fields.data.projectId, {
      name: file.name,
      type: file.type,
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
  });
}
