/** Shown when a name has no letters at all. */
export const NO_INITIALS = "?";

/**
 * Up to two uppercase initials of a name. Digits and punctuation never count:
 * each word contributes its first letter, the first and the last word are
 * used, and a single word gives its first two letters
 * ("02 - Modelado 3D" -> "MD", "Ana María López" -> "AL", "Ana" -> "AN").
 * A name without letters gives "?".
 */
export function nameInitials(name: string): string {
  const letters = name
    .split(/\s+/)
    .map((word) => word.match(/\p{L}/gu) ?? [])
    .filter((chars) => chars.length > 0);
  if (letters.length === 0) return NO_INITIALS;
  const picked =
    letters.length > 1 ? [letters[0][0], letters[letters.length - 1][0]] : letters[0].slice(0, 2);
  return picked.join("").toLocaleUpperCase("es-MX");
}
