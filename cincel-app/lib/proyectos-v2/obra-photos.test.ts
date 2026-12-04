// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { DriveAdminError, type DriveFile } from "@/lib/google/drive-admin";

import {
  OBRA_PHOTO_ERRORS,
  OBRA_PHOTO_MAX_BYTES,
  PHOTOS_FOLDER_NAME,
  detectPhotoKind,
  ensurePhotosFolder,
  obraPhotoCacheValues,
  obraPhotoErrorText,
  obraPhotoFileError,
  obraPhotoName,
  uploadObraPhotoToDrive,
  type UploadDeps,
} from "./obra-photos";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const HEIC = new Uint8Array([0, 0, 0, 24, ...Array.from("ftypheic", (c) => c.charCodeAt(0))]);

const folder = (id: string, trashed = false): DriveFile => ({ id, name: PHOTOS_FOLDER_NAME, mimeType: "x", trashed });

describe("detectPhotoKind", () => {
  it("reads the real format from the bytes", () => {
    expect(detectPhotoKind(JPEG)).toBe("jpeg");
    expect(detectPhotoKind(PNG)).toBe("png");
    expect(detectPhotoKind(HEIC)).toBe("heic");
    expect(detectPhotoKind(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]))).toBeNull();
  });
});

describe("obraPhotoFileError", () => {
  it("accepts JPG, PNG and HEIC up to 10 MB", () => {
    expect(obraPhotoFileError({ size: 1000, type: "image/jpeg", name: "a.jpg" })).toBeNull();
    expect(obraPhotoFileError({ size: 1000, type: "image/png", name: "a.png" })).toBeNull();
    expect(obraPhotoFileError({ size: 1000, type: "", name: "IMG_1.HEIC" })).toBeNull();
    expect(obraPhotoFileError({ size: OBRA_PHOTO_MAX_BYTES, type: "image/jpeg", name: "a.jpg" })).toBeNull();
  });

  it("rejects empty, oversized and other types with Spanish copy", () => {
    expect(obraPhotoFileError({ size: 0, type: "image/jpeg", name: "a.jpg" })).toBe(OBRA_PHOTO_ERRORS.empty);
    expect(obraPhotoFileError({ size: OBRA_PHOTO_MAX_BYTES + 1, type: "image/jpeg", name: "a.jpg" })).toBe(
      OBRA_PHOTO_ERRORS.tooLarge,
    );
    expect(obraPhotoFileError({ size: 10, type: "application/pdf", name: "a.pdf" })).toBe(OBRA_PHOTO_ERRORS.invalidType);
    expect(obraPhotoFileError({ size: 10, type: "image/gif", name: "a.gif" })).toBe(OBRA_PHOTO_ERRORS.invalidType);
  });
});

describe("obraPhotoErrorText", () => {
  it("passes the Spanish copy of the upload through", () => {
    expect(obraPhotoErrorText(new Error(OBRA_PHOTO_ERRORS.driveNotReady))).toBe(OBRA_PHOTO_ERRORS.driveNotReady);
    expect(obraPhotoErrorText(new Error(OBRA_PHOTO_ERRORS.tooLarge))).toBe(OBRA_PHOTO_ERRORS.tooLarge);
    expect(obraPhotoErrorText(OBRA_PHOTO_ERRORS.driveFailed)).toBe(OBRA_PHOTO_ERRORS.driveFailed);
  });

  it("maps codes and hides anything else behind a plain sentence", () => {
    expect(obraPhotoErrorText(new Error("FORBIDDEN: fotos de obra"))).toBe("No tienes permiso para realizar esta acción.");
    expect(obraPhotoErrorText(new Error("GOOGLE_SHARED_DRIVE_ID no está configurado"))).toBe(
      "No se pudo subir la foto. Inténtalo de nuevo.",
    );
    expect(obraPhotoErrorText(undefined)).toBe("No se pudo subir la foto. Inténtalo de nuevo.");
  });

  it("never carries an environment variable name", () => {
    for (const text of Object.values(OBRA_PHOTO_ERRORS)) expect(text).not.toMatch(/GOOGLE_|SA_/);
  });
});

describe("obraPhotoName", () => {
  it("keeps the base name and uses the stored format's extension", () => {
    expect(obraPhotoName("IMG 1.HEIC", "jpeg", new Date())).toBe("IMG 1.jpg");
    expect(obraPhotoName("a/b\\c.png", "png", new Date())).toBe("a b c.png");
    expect(obraPhotoName("", "jpeg", new Date("2026-11-20T10:00:00Z"))).toBe("Foto 2026-11-20.jpg");
  });
});

describe("ensurePhotosFolder", () => {
  it("reuses the stored folder without creating anything", async () => {
    const drive = { get: vi.fn().mockResolvedValue(folder("f1")), list: vi.fn(), createFolder: vi.fn() };
    const save = vi.fn();
    const id = await ensurePhotosFolder(
      { internalFolderId: "int", photosFolderId: "f1" },
      { drive, savePhotosFolderId: save },
    );
    expect(id).toBe("f1");
    expect(drive.createFolder).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("creates it under the internal folder on the first upload and keeps the id", async () => {
    const drive = {
      get: vi.fn(),
      list: vi.fn().mockResolvedValue({ files: [] }),
      createFolder: vi.fn().mockResolvedValue(folder("new")),
    };
    const save = vi.fn();
    const id = await ensurePhotosFolder(
      { internalFolderId: "int", photosFolderId: null },
      { drive, savePhotosFolderId: save },
    );
    expect(id).toBe("new");
    expect(drive.createFolder).toHaveBeenCalledWith(PHOTOS_FOLDER_NAME, "int");
    expect(save).toHaveBeenCalledWith("new");
  });

  it("finds an existing folder by name and recreates a trashed or missing stored one", async () => {
    const drive = {
      get: vi.fn().mockRejectedValue(new DriveAdminError("gone", 404, "notFound")),
      list: vi.fn().mockResolvedValue({ files: [folder("found")] }),
      createFolder: vi.fn(),
    };
    const save = vi.fn();
    const id = await ensurePhotosFolder(
      { internalFolderId: "int", photosFolderId: "old" },
      { drive, savePhotosFolderId: save },
    );
    expect(id).toBe("found");
    expect(save).toHaveBeenCalledWith("found");
    expect(drive.createFolder).not.toHaveBeenCalled();
  });
});

describe("uploadObraPhotoToDrive", () => {
  function deps(overrides: Partial<UploadDeps> = {}): UploadDeps {
    return {
      drive: {
        get: vi.fn().mockResolvedValue(folder("f1")),
        list: vi.fn(),
        createFolder: vi.fn(),
        uploadResumable: vi.fn().mockResolvedValue({ id: "file1", name: "x.jpg", mimeType: "image/jpeg" }),
      },
      savePhotosFolderId: vi.fn(),
      sanitize: vi.fn().mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]), kind: "jpeg" }),
      ...overrides,
    };
  }
  const project = { internalFolderId: "int", photosFolderId: "f1" };

  it("uploads the sanitized bytes, never the original, into the photos folder", async () => {
    const d = deps();
    const { file, name } = await uploadObraPhotoToDrive(project, { name: "IMG_1.heic", type: "", bytes: HEIC }, d);
    expect(d.sanitize).toHaveBeenCalledWith(HEIC, "heic");
    expect(d.drive.uploadResumable).toHaveBeenCalledWith(
      expect.objectContaining({ name: "IMG_1.jpg", parentId: "f1", mimeType: "image/jpeg", size: 3, body: new Uint8Array([1, 2, 3]) }),
    );
    expect(file.id).toBe("file1");
    expect(name).toBe("IMG_1.jpg");
  });

  it("rejects a file whose bytes are not an image, whatever its declared type", async () => {
    const d = deps();
    await expect(
      uploadObraPhotoToDrive(project, { name: "a.jpg", type: "image/jpeg", bytes: new Uint8Array(20) }, d),
    ).rejects.toThrow(OBRA_PHOTO_ERRORS.invalidType);
    expect(d.drive.uploadResumable).not.toHaveBeenCalled();
  });

  it("rejects an image that can't be decoded and uploads nothing", async () => {
    const d = deps({ sanitize: vi.fn().mockResolvedValue(null) });
    await expect(uploadObraPhotoToDrive(project, { name: "a.jpg", type: "image/jpeg", bytes: JPEG }, d)).rejects.toThrow(
      OBRA_PHOTO_ERRORS.malformed,
    );
    expect(d.drive.uploadResumable).not.toHaveBeenCalled();
  });
});

describe("obraPhotoCacheValues", () => {
  it("records the folder used and Drive's createdTime", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    const values = obraPhotoCacheValues(
      { id: "f1", name: "a.jpg", mimeType: "image/jpeg", size: "42", createdTime: "2026-11-30T10:00:00.000Z" },
      "folder-1",
      now,
    );
    expect(values.parentFolderId).toBe("folder-1");
    expect(values.driveCreatedAt).toEqual(new Date("2026-11-30T10:00:00.000Z"));
    expect(values.sizeBytes).toBe(42);
  });

  it("leaves driveCreatedAt empty when Drive sends no usable createdTime", () => {
    const base = { id: "f1", name: "a.jpg", mimeType: "image/jpeg" };
    expect(obraPhotoCacheValues(base, "x", new Date()).driveCreatedAt).toBeNull();
    expect(obraPhotoCacheValues({ ...base, createdTime: "nope" }, "x", new Date()).driveCreatedAt).toBeNull();
  });
});

describe("uploadObraPhotoToDrive folderId", () => {
  it("returns the folder the upload used", async () => {
    const uploadResumable = vi.fn(async () => ({ id: "p1", name: "n", mimeType: "image/jpeg" }));
    const deps = {
      drive: { get: vi.fn(), list: vi.fn(async () => ({ files: [] })), createFolder: vi.fn(async () => folder("new-folder")), uploadResumable },
      sanitize: async () => ({ bytes: JPEG, kind: "jpeg" as const }),
      savePhotosFolderId: vi.fn(async () => {}),
    } as unknown as UploadDeps;
    const res = await uploadObraPhotoToDrive(
      { internalFolderId: "int", photosFolderId: null },
      { name: "a.jpg", type: "image/jpeg", bytes: JPEG },
      deps,
    );
    expect(res.folderId).toBe("new-folder");
    expect(uploadResumable).toHaveBeenCalledWith(expect.objectContaining({ parentId: "new-folder" }));
  });
});
