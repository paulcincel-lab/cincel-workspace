"use server";

import { notImplementedResult } from "@/lib/stubs";
import type { ObraPhoto } from "@/lib/types/proyectos-v2";
import type { ActionResult } from "@/lib/types/schedule";

/**
 * Fotos de obra writes (#1197, plan P7). Stub: answers
 * `{ ok: false, error: "NOT_IMPLEMENTED" }` until #1214 implements it.
 */

/**
 * Uploads one photo to the "Fotos de obra" subfolder of the project's
 * internal Drive folder (created on demand). `form` carries `projectId` and
 * the image `file`.
 */
export async function uploadObraPhotoAction(form: FormData): Promise<ActionResult<ObraPhoto>> {
  return notImplementedResult(form);
}
