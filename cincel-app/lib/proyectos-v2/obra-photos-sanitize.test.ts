// @vitest-environment node
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { detectPhotoKind } from "./obra-photos";
import { sanitizeObraPhoto } from "./obra-photos-sanitize";

async function jpegWithLocation(): Promise<Uint8Array> {
  return sharp({ create: { width: 40, height: 30, channels: 3, background: "#808080" } })
    .withExif({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "19/1 25/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "99/1 8/1 0/1" } })
    .jpeg()
    .toBuffer();
}

describe("sanitizeObraPhoto", () => {
  it("removes the EXIF location from a JPEG and keeps it a JPEG", async () => {
    const original = await jpegWithLocation();
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const clean = await sanitizeObraPhoto(original, "jpeg");
    expect(clean?.kind).toBe("jpeg");
    expect(detectPhotoKind(clean!.bytes)).toBe("jpeg");
    expect((await sharp(clean!.bytes).metadata()).exif).toBeUndefined();
  });

  it("keeps a PNG a PNG without metadata", async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#fff" } }).png().toBuffer();
    const clean = await sanitizeObraPhoto(png, "png");
    expect(clean?.kind).toBe("png");
    expect(detectPhotoKind(clean!.bytes)).toBe("png");
  });

  it("answers null for bytes it can't decode", async () => {
    expect(await sanitizeObraPhoto(new Uint8Array([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0]), "jpeg")).toBeNull();
  });
});
