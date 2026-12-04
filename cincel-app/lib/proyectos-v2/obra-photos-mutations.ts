"use client";

import type { QueryKey } from "@tanstack/react-query";

import { uploadObraPhotoAction } from "@/lib/actions/project-photos-actions";
import { setProjectCoverAction } from "@/lib/actions/projects-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import type { ObraPhoto } from "@/lib/types/proyectos-v2";

/**
 * What a new photo or a cover change touches (#1214): the project's photos,
 * shell and Resumen (all under `detail(id)`) and the list thumbnails.
 */
export function obraPhotoInvalidations(projectId: string): QueryKey[] {
  return [qk.proyectos.fotos(projectId), qk.proyectos.detail(projectId), qk.proyectos.list()];
}

/**
 * Uploads one photo. Call `mutateAsync` once per file; every call refreshes the
 * gallery, carousel and list. A failure throws to the caller, which shows
 * `obraPhotoErrorText(error)` inline next to the files it kept (#1233), so no toast.
 */
export function useUploadObraPhotoMutation(projectId: string) {
  return useActionMutation<File, ObraPhoto>(
    (file) => {
      const form = new FormData();
      form.set("projectId", projectId);
      form.set("file", file);
      return uploadObraPhotoAction(form);
    },
    { onFormError: () => undefined, invalidate: () => obraPhotoInvalidations(projectId) },
  );
}

/** "Usar como portada" (`driveFileId`) and "Quitar portada" (`null`). */
export function useSetCoverMutation(projectId: string) {
  return useActionMutation<string | null, { id: string }>(
    (driveFileId) => setProjectCoverAction({ id: projectId, driveFileId }),
    {
      errorContext: { entity: "project" },
      successToast: (): string => "Portada actualizada",
      invalidate: () => obraPhotoInvalidations(projectId),
    },
  );
}
