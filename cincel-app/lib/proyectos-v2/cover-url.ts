/**
 * Cover thumbnail URL (plan P6, #1207). Client-safe: loaders build it for every
 * row and card, and the URL carries `v=<cover_updated_at>` so a changed cover
 * is a new URL and the old one can be cached as immutable.
 */

export const COVER_WIDTHS = [128, 256, 640] as const;
export type CoverWidth = (typeof COVER_WIDTHS)[number];

export function isCoverWidth(value: number): value is CoverWidth {
  return (COVER_WIDTHS as readonly number[]).includes(value);
}

/** `/api/proyectos/[id]/cover?w=<width>&v=<version>`; the version is the epoch of `cover_updated_at` (0 without one). */
export function projectCoverUrl(
  id: string,
  coverUpdatedAt: Date | string | null | undefined,
  w: CoverWidth = 256,
): string {
  const time = coverUpdatedAt ? new Date(coverUpdatedAt).getTime() : 0;
  const version = Number.isFinite(time) ? time : 0;
  return `/api/proyectos/${encodeURIComponent(id)}/cover?w=${w}&v=${version}`;
}
