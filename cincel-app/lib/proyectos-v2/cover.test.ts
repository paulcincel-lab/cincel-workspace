// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { DriveAdminError } from "@/lib/google/drive-admin";

import {
  coverThumbResponse,
  createCoverResolver,
  etagMatches,
  getCoverThumb,
  isProjectCoverFile,
  normalizeCoverFileId,
  thumbEtag,
  type CoverThumbDeps,
  type StoredThumb,
} from "./cover";
import { projectCoverUrl } from "./cover-url";

describe("projectCoverUrl", () => {
  it("versions the URL with cover_updated_at, so a changed cover is a new URL", () => {
    const a = projectCoverUrl("p1", "2026-11-01T10:00:00.000Z", 128);
    const b = projectCoverUrl("p1", "2026-11-02T10:00:00.000Z", 128);
    expect(a).toBe(`/api/proyectos/p1/cover?w=128&v=${Date.parse("2026-11-01T10:00:00.000Z")}`);
    expect(a).not.toBe(b);
  });

  it("uses version 0 without a cover_updated_at and 256 by default", () => {
    expect(projectCoverUrl("p1", null)).toBe("/api/proyectos/p1/cover?w=256&v=0");
  });
});

describe("normalizeCoverFileId", () => {
  it("trims and turns blanks into null", () => {
    expect(normalizeCoverFileId("  abc ")).toBe("abc");
    expect(normalizeCoverFileId("   ")).toBeNull();
    expect(normalizeCoverFileId(null)).toBeNull();
  });
});

describe("createCoverResolver", () => {
  const list = vi.fn();
  const drive = { list };
  const resolver = (now = () => 0) => createCoverResolver({ getDrive: () => drive, now });

  it("returns the set cover without calling Drive", async () => {
    list.mockReset();
    expect(await resolver().resolve("p1", { coverDriveFileId: "set", photosFolderId: "fotos" })).toBe("set");
    expect(list).not.toHaveBeenCalled();
  });

  it("falls back to the newest Fotos de obra photo and remembers it", async () => {
    list.mockReset();
    list.mockResolvedValue({ files: [{ id: "newest" }] });
    let clock = 0;
    const r = resolver(() => clock);
    const project = { coverDriveFileId: null, photosFolderId: "fotos" };
    expect(await r.resolve("p1", project)).toBe("newest");
    expect(await r.resolve("p1", project)).toBe("newest");
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ parentId: "fotos", orderBy: "createdTime desc" }));
    clock = 10 * 60_000;
    await r.resolve("p1", project);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it("is null without a cover, a photos folder or any photo", async () => {
    list.mockReset();
    list.mockResolvedValue({ files: [] });
    expect(await resolver().resolve("p1", { coverDriveFileId: null, photosFolderId: null })).toBeNull();
    expect(list).not.toHaveBeenCalled();
    expect(await resolver().resolve("p1", { coverDriveFileId: null, photosFolderId: "fotos" })).toBeNull();
  });

  it("is null when the photos folder is gone from Drive", async () => {
    list.mockReset();
    list.mockRejectedValue(new DriveAdminError("nf", 404, "notFound"));
    expect(await resolver().resolve("p1", { coverDriveFileId: null, photosFolderId: "fotos" })).toBeNull();
  });
});

function thumbDeps(overrides: Partial<CoverThumbDeps> = {}): CoverThumbDeps {
  return {
    getStored: vi.fn(async () => null),
    putStored: vi.fn(async () => undefined),
    fetchOriginal: vi.fn(async () => ({ bytes: new Uint8Array([1, 2, 3]), contentType: "image/jpeg" })),
    resize: vi.fn(async () => ({ bytes: new Uint8Array([9, 9]), contentType: "image/webp" })),
    ...overrides,
  };
}

describe("getCoverThumb", () => {
  it("a warm request does no Drive call", async () => {
    const stored: StoredThumb = { bytes: new Uint8Array([7]), contentType: "image/webp", etag: '"x"' };
    const deps = thumbDeps({ getStored: vi.fn(async () => stored) });
    expect(await getCoverThumb("f1", 128, deps)).toBe(stored);
    expect(deps.fetchOriginal).not.toHaveBeenCalled();
    expect(deps.resize).not.toHaveBeenCalled();
  });

  it("a miss resizes once and stores the result with its ETag", async () => {
    const deps = thumbDeps();
    const thumb = await getCoverThumb("f1", 640, deps);
    expect(deps.resize).toHaveBeenCalledWith(expect.any(Uint8Array), 640);
    expect(thumb?.etag).toBe(thumbEtag(new Uint8Array([9, 9])));
    expect(deps.putStored).toHaveBeenCalledWith("f1", 640, thumb);
  });

  it("is null when Drive has no file, the file is not an image or cannot be resized", async () => {
    expect(await getCoverThumb("f1", 128, thumbDeps({ fetchOriginal: vi.fn(async () => null) }))).toBeNull();
    const pdf = thumbDeps({ fetchOriginal: vi.fn(async () => ({ bytes: new Uint8Array([1]), contentType: "application/pdf" })) });
    expect(await getCoverThumb("f1", 128, pdf)).toBeNull();
    const broken = thumbDeps({ resize: vi.fn(async () => null) });
    expect(await getCoverThumb("f1", 128, broken)).toBeNull();
    expect(broken.putStored).not.toHaveBeenCalled();
  });
});

describe("coverThumbResponse", () => {
  const thumb: StoredThumb = { bytes: new Uint8Array([1, 2]), contentType: "image/webp", etag: '"abc"' };

  it("sends the image with ETag and immutable caching", async () => {
    const res = coverThumbResponse(thumb, null);
    expect(res.status).toBe(200);
    expect(res.headers.get("ETag")).toBe('"abc"');
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=31536000, immutable");
    expect(res.headers.get("Content-Type")).toBe("image/webp");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([1, 2]));
  });

  it("answers 304 when If-None-Match names the ETag", () => {
    expect(coverThumbResponse(thumb, '"abc"').status).toBe(304);
    expect(coverThumbResponse(thumb, 'W/"abc", "other"').status).toBe(304);
    expect(coverThumbResponse(thumb, '"other"').status).toBe(200);
  });

  it("etagMatches handles *", () => {
    expect(etagMatches("*", '"abc"')).toBe(true);
    expect(etagMatches(null, '"abc"')).toBe(false);
  });
});

describe("isProjectCoverFile", () => {
  const get = vi.fn();
  const breadcrumbs = vi.fn();
  const deps = { getDrive: () => ({ get }), breadcrumbs };

  it("accepts a live image under the project folder", async () => {
    get.mockResolvedValue({ id: "f", name: "a.jpg", mimeType: "image/jpeg", parents: ["fotos"] });
    breadcrumbs.mockResolvedValue([]);
    expect(await isProjectCoverFile("f", "proj", deps)).toBe(true);
    expect(breadcrumbs).toHaveBeenCalledWith("fotos", "proj");
  });

  it("rejects a file of another project", async () => {
    get.mockResolvedValue({ id: "f", name: "a.jpg", mimeType: "image/jpeg", parents: ["otro"] });
    const error = new Error("No encontrado");
    error.name = "StaffFolderNotFoundError";
    breadcrumbs.mockRejectedValue(error);
    expect(await isProjectCoverFile("f", "proj", deps)).toBe(false);
  });

  it("rejects non-images, trashed or unknown files and projects without a folder", async () => {
    get.mockResolvedValue({ id: "f", name: "a.pdf", mimeType: "application/pdf", parents: ["fotos"] });
    expect(await isProjectCoverFile("f", "proj", deps)).toBe(false);
    get.mockResolvedValue({ id: "f", name: "a.jpg", mimeType: "image/jpeg", parents: ["fotos"], trashed: true });
    expect(await isProjectCoverFile("f", "proj", deps)).toBe(false);
    get.mockRejectedValue(new DriveAdminError("nf", 404, "notFound"));
    expect(await isProjectCoverFile("f", "proj", deps)).toBe(false);
    expect(await isProjectCoverFile("f", null, deps)).toBe(false);
  });
});
