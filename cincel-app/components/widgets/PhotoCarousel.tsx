import Link from "next/link";
import { Camera } from "lucide-react";

import { EmptyState } from "@/components/shell/EmptyState";
import { PhotoCarouselTrack } from "@/components/widgets/PhotoCarouselTrack";
import { Card } from "@/components/ui/shadcn/card";
import type { ObraPhoto } from "@/lib/types/proyectos-v2";
import { cn } from "@/lib/utils";

/**
 * CSS scroll-snap carousel of up to 5 photos with dots as buttons, swipe, a
 * "Ver todas" link and an empty state ("Sube fotos de obra"). A server
 * component: without photos it ships no client code; the interactive track
 * (dots, arrow keys) is a client component rendered only when there are photos.
 */
export type PhotoCarouselProps = {
  photos: ObraPhoto[];
  /** Where "Ver todas" goes (the Archivos gallery). */
  viewAllHref: string;
  /** Whether the empty state offers the upload. */
  canUpload?: boolean;
  className?: string;
};

export const PHOTO_CAROUSEL_MAX = 5;

export function PhotoCarousel({ photos, viewAllHref, canUpload = false, className }: PhotoCarouselProps) {
  const shown = photos.slice(0, PHOTO_CAROUSEL_MAX);
  return (
    <Card data-slot="photo-carousel" className={cn("overflow-hidden p-0", className)}>
      {shown.length === 0 ? (
        <EmptyState
          icon={Camera}
          title="Sube fotos de obra"
          description={canUpload ? "Las fotos que subas a Archivos aparecen aquí." : "Aún no hay fotos de obra."}
          action={canUpload ? { label: "Subir fotos", href: viewAllHref } : undefined}
        />
      ) : (
        <div className="relative">
          <PhotoCarouselTrack photos={shown} />
          <Link
            href={viewAllHref}
            className="absolute top-3 right-3 rounded-full bg-background/90 px-3 py-1 text-[13px] font-medium text-foreground shadow-(--shadow-card) hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Ver todas
          </Link>
        </div>
      )}
    </Card>
  );
}
