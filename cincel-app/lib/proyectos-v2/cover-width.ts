import type { CoverWidth } from "@/lib/proyectos-v2/cover-url";

/** The same cover URL at another width (`?w=`): the list ships 128 px, a card asks for more. */
export function coverUrlAtWidth(url: string, width: CoverWidth): string {
  return url.replace(/([?&])w=\d+/, `$1w=${width}`);
}

/** `srcSet` of a cover on a card: 256 px, and 640 px for dense screens. */
export function coverSrcSet(url: string): string {
  return `${coverUrlAtWidth(url, 256)} 1x, ${coverUrlAtWidth(url, 640)} 2x`;
}
