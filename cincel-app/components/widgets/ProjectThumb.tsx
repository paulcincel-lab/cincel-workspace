import { getPersonInitials } from "@/components/ui/TeamMultiSelect";
import { cn } from "@/lib/utils";

/**
 * A 64 x 40 project thumbnail in a fixed box (no layout shift), `radius-sm`,
 * lazy unless `priority`; falls back to the project's initials on `muted`.
 * Takes a URL from the cover route, never a Drive id.
 */
export type ProjectThumbProps = {
  /** The project's name: alt text ("Foto de <proyecto>") and initials. */
  name: string;
  /** A cover route URL, or null for the initials. */
  src: string | null;
  priority?: boolean;
  className?: string;
};

export const PROJECT_THUMB_WIDTH = 64;
export const PROJECT_THUMB_HEIGHT = 40;

export function ProjectThumb({ name, src, priority = false, className }: ProjectThumbProps) {
  const box = cn("block h-10 w-16 shrink-0 rounded-sm", className);
  if (!src) {
    return (
      <span
        data-slot="project-thumb"
        data-fallback=""
        role="img"
        aria-label={`Foto de ${name}`}
        className={cn(box, "flex items-center justify-center bg-muted text-xs font-semibold text-muted-foreground")}
      >
        <span aria-hidden="true">{getPersonInitials(name)}</span>
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the cover route serves a fixed-size thumbnail
    <img
      data-slot="project-thumb"
      src={src}
      alt={`Foto de ${name}`}
      width={PROJECT_THUMB_WIDTH}
      height={PROJECT_THUMB_HEIGHT}
      loading={priority ? "eager" : "lazy"}
      className={cn(box, "object-cover")}
    />
  );
}
