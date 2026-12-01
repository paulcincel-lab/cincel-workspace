"use client";

import { useSuspenseQuery } from "@tanstack/react-query";

import { ObraPhotoUploader } from "@/components/proyectos/ObraPhotoUploader";
import { ObraPhotoGrid } from "@/components/widgets/ObraPhotoGrid";
import { proyectoFotosOptions } from "@/lib/query/options/proyectos";
import { useSetCoverMutation } from "@/lib/proyectos-v2/obra-photos-mutations";

export const EMPTY_OBRA_PHOTOS = "Aún no hay fotos de obra";

/**
 * "Fotos de obra" of Archivos (#1214): the dropzone for people who can edit
 * the project and a grid of the photos in the project's Drive folder, each
 * with "Usar como portada". Reads `proyectos.fotos(id)`, prefetched by the page.
 */
export function ObraPhotosGallery({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const { data } = useSuspenseQuery(proyectoFotosOptions(projectId));
  const setCover = useSetCoverMutation(projectId);

  return (
    <section aria-labelledby="obra-photos-title" className="flex flex-col gap-3">
      <h2 id="obra-photos-title" className="text-base font-semibold">
        Fotos de obra
      </h2>
      {canEdit ? <ObraPhotoUploader projectId={projectId} /> : null}
      {data.photos.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {EMPTY_OBRA_PHOTOS}
          {canEdit ? ". Sube las primeras para verlas aquí y como portada del proyecto." : "."}
        </p>
      ) : (
        <ObraPhotoGrid
          photos={data.photos}
          canSetCover={canEdit}
          pendingId={setCover.isPending ? (setCover.variables ?? null) : null}
          onSetCover={(driveFileId) => setCover.mutate(driveFileId)}
        />
      )}
    </section>
  );
}
