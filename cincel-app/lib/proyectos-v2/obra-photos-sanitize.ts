import sharp from "sharp";

import type { ObraPhotoKind, SanitizedPhoto } from "./obra-photos";

/**
 * Re-encodes the photo with sharp: the orientation is applied to the pixels
 * and every metadata block (EXIF with the GPS location, XMP, IPTC) is left
 * out, which sharp does unless `keepMetadata` is asked for. HEIC becomes JPEG.
 * Null when the bytes can't be decoded.
 */
export async function sanitizeObraPhoto(bytes: Uint8Array, kind: ObraPhotoKind): Promise<SanitizedPhoto | null> {
  try {
    const image = sharp(bytes, { failOn: "error" }).rotate();
    if (kind === "png") return { bytes: await image.png().toBuffer(), kind: "png" };
    return { bytes: await image.jpeg({ quality: 90, mozjpeg: true }).toBuffer(), kind: "jpeg" };
  } catch {
    return null;
  }
}
