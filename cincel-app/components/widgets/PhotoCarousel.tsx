import type { ObraPhoto } from "@/lib/types/proyectos-v2";

/**
 * Proyectos v2 contract stub (#1197; #1201 owns the body): CSS scroll-snap
 * carousel of up to 5 photos with dots as buttons, swipe, a "Ver todas" link
 * and an empty state ("Sube fotos de obra"). Renders nothing for now.
 */
export type PhotoCarouselProps = {
  photos: ObraPhoto[];
  /** Where "Ver todas" goes (the Archivos gallery). */
  viewAllHref: string;
  /** Whether the empty state offers the upload. */
  canUpload?: boolean;
  className?: string;
};

export function PhotoCarousel(props: PhotoCarouselProps) {
  void props;
  return null;
}
