import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardContent, CardFooter } from "@/components/ui/shadcn/card";
import type { ObraPhoto } from "@/lib/types/proyectos-v2";

export type ObraPhotoGridProps = {
  photos: ObraPhoto[];
  /** Whether each photo offers "Usar como portada". */
  canSetCover: boolean;
  /** The Drive id of the photo being set as cover, to disable its button. */
  pendingId?: string | null;
  onSetCover: (driveFileId: string) => void;
};

/** The "Fotos de obra" grid of Archivos: one card per photo with its cover state and action. */
export function ObraPhotoGrid({ photos, canSetCover, pendingId = null, onSetCover }: ObraPhotoGridProps) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Fotos de obra">
      {photos.map((photo) => (
        <li key={photo.driveFileId}>
          <Card size="sm" className="h-full overflow-hidden py-0">
            <CardContent className="relative aspect-4/3 p-0">
              {/* eslint-disable-next-line @next/next/no-img-element -- the cached cover route serves a sized thumbnail */}
              <img src={photo.url} alt={photo.name} loading="lazy" className="size-full object-cover" />
              {photo.isCover ? (
                <Badge className="absolute top-2 left-2" variant="secondary">
                  Portada
                </Badge>
              ) : null}
            </CardContent>
            <CardFooter className="flex flex-col items-stretch gap-2 pb-3">
              <p className="truncate text-sm" title={photo.name}>
                {photo.name}
              </p>
              {canSetCover && !photo.isCover ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pendingId === photo.driveFileId}
                  onClick={() => onSetCover(photo.driveFileId)}
                >
                  Usar como portada
                </Button>
              ) : null}
            </CardFooter>
          </Card>
        </li>
      ))}
    </ul>
  );
}
