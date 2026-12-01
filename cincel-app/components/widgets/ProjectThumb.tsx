/**
 * Proyectos v2 contract stub (#1197; #1200 owns the body): a 64 x 40
 * thumbnail with `radius-sm`, `width`/`height` set and `loading="lazy"`
 * unless `priority`; falls back to the project's initials on `muted`.
 * Takes a URL from the cover route, never a Drive id. Renders nothing for now.
 */
export type ProjectThumbProps = {
  /** The project's name: alt text ("Foto de <proyecto>") and initials. */
  name: string;
  /** A cover route URL, or null for the initials. */
  src: string | null;
  priority?: boolean;
  className?: string;
};

export function ProjectThumb(props: ProjectThumbProps) {
  void props;
  return null;
}
