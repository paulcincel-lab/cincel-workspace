/**
 * URL of one Fotos de obra thumbnail (plan P6 and P7, #1212). Client-safe. It
 * goes through the cached cover route and names the photo by its `drive_files`
 * row, never by its Drive id: `/api/proyectos/[id]/cover?w=<width>&photo=<row>&v=<version>`.
 */
import type { CoverWidth } from "./cover-url";

export function obraPhotoUrl(
  projectId: string,
  photoRowId: string,
  coverUpdatedAt: Date | string | null | undefined,
  w: CoverWidth = 256,
): string {
  const time = coverUpdatedAt ? new Date(coverUpdatedAt).getTime() : 0;
  const version = Number.isFinite(time) ? time : 0;
  return `/api/proyectos/${encodeURIComponent(projectId)}/cover?w=${w}&photo=${encodeURIComponent(photoRowId)}&v=${version}`;
}
