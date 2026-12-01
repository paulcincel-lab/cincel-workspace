import { isDriveNotFound, type DriveAdmin, type DriveFile } from "@/lib/google/drive-admin";

/**
 * Fotos de obra upload (plan P7, P11, #1214). No `server-only` and every
 * dependency is passed in, so the rules and the flow are testable without a
 * database, Google or sharp; `obra-photos-app.ts` wires the real ones.
 */

export const OBRA_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** The `accept` list of the dropzone: JPG, PNG and HEIC. */
export const OBRA_PHOTO_ACCEPT = [
  "image/jpeg",
  "image/png",
  "image/heic",
  "image/heif",
  ".jpg",
  ".jpeg",
  ".png",
  ".heic",
  ".heif",
] as const;
export const PHOTOS_FOLDER_NAME = "Fotos de obra";

export const OBRA_PHOTO_ERRORS = {
  forbidden: "FORBIDDEN: fotos de obra",
  invalid: "INVALID: fotos de obra",
  notFound: "NOT_FOUND: project",
  empty: "La foto está vacía.",
  tooLarge: "La foto pesa más de 10 MB.",
  invalidType: "Solo se aceptan fotos JPG, PNG o HEIC.",
  malformed: "No se pudo leer la foto.",
  rateLimited: "Has subido demasiadas fotos. Inténtalo más tarde.",
  driveNotReady: "La carpeta del proyecto en Drive aún no está lista.",
  driveUnavailable: "No se pudo conectar con Drive.",
} as const;

export type ObraPhotoKind = "jpeg" | "png" | "heic";

/** The real format of the bytes (never the declared type); null for anything else. */
export function detectPhotoKind(bytes: Uint8Array): ObraPhotoKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(4, 8)) === "ftyp") {
    const brand = String.fromCharCode(...bytes.slice(8, 12));
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1", "heif"].includes(brand)) return "heic";
  }
  return null;
}

const ACCEPTED_EXTENSIONS = /\.(jpe?g|png|heic|heif)$/i;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/heic", "image/heif"]);

/** The Spanish message for a file that can't be uploaded, or null when it is acceptable. Size and declared type only. */
export function obraPhotoFileError(file: { size: number; type: string; name: string }): string | null {
  if (file.size <= 0) return OBRA_PHOTO_ERRORS.empty;
  if (file.size > OBRA_PHOTO_MAX_BYTES) return OBRA_PHOTO_ERRORS.tooLarge;
  // HEIC often arrives with an empty type, so the extension counts too.
  if (!ACCEPTED_TYPES.has(file.type.toLowerCase()) && !ACCEPTED_EXTENSIONS.test(file.name)) {
    return OBRA_PHOTO_ERRORS.invalidType;
  }
  return null;
}

const EXTENSION: Record<"jpeg" | "png", { ext: string; mime: string }> = {
  jpeg: { ext: "jpg", mime: "image/jpeg" },
  png: { ext: "png", mime: "image/png" },
};

/** The stored name: the original base name cleaned, with the extension of the stored format. */
export function obraPhotoName(original: string, stored: "jpeg" | "png", now: Date): string {
  const base = original
    .replace(/\.[^.]*$/, "")
    .replace(/[/\\\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const safe = Array.from(base || `Foto ${now.toISOString().slice(0, 10)}`).slice(0, 120).join("").trim();
  return `${safe}.${EXTENSION[stored].ext}`;
}

/** The sanitized image: pixels only, EXIF (location included) removed, HEIC converted to JPEG. */
export type SanitizedPhoto = { bytes: Uint8Array; kind: "jpeg" | "png" };

export type FolderDeps = {
  drive: Pick<DriveAdmin, "get" | "list" | "createFolder">;
  /** Saves `photos_folder_id` on the project. */
  savePhotosFolderId(folderId: string): Promise<void>;
};

/**
 * The "Fotos de obra" folder under the internal folder: the stored id when it
 * is still alive, else the one found by name, else a new one (created on the
 * first upload). The id is kept in `photos_folder_id`.
 */
export async function ensurePhotosFolder(
  project: { internalFolderId: string; photosFolderId: string | null },
  deps: FolderDeps,
): Promise<string> {
  const stored = project.photosFolderId?.trim() || null;
  if (stored) {
    try {
      const folder = await deps.drive.get(stored, "id,name,mimeType,parents,trashed");
      if (folder.trashed !== true) return folder.id;
    } catch (error) {
      if (!isDriveNotFound(error)) throw error;
    }
  }
  const { files } = await deps.drive.list({
    parentId: project.internalFolderId,
    q: `name = '${PHOTOS_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder'`,
    pageSize: 1,
    fields: "id,name,mimeType",
  });
  const folderId = files[0]?.id ?? (await deps.drive.createFolder(PHOTOS_FOLDER_NAME, project.internalFolderId)).id;
  await deps.savePhotosFolderId(folderId);
  return folderId;
}

export type UploadDeps = FolderDeps & {
  drive: Pick<DriveAdmin, "get" | "list" | "createFolder" | "uploadResumable">;
  sanitize(bytes: Uint8Array, kind: ObraPhotoKind): Promise<SanitizedPhoto | null>;
  now?: () => Date;
};

export type UploadedPhoto = { file: DriveFile; name: string };

/**
 * Validates the bytes, strips the metadata, makes sure the folder exists and
 * uploads. Throws `Error` with the Spanish copy for what the person can fix.
 */
export async function uploadObraPhotoToDrive(
  project: { internalFolderId: string; photosFolderId: string | null },
  file: { name: string; type: string; bytes: Uint8Array },
  deps: UploadDeps,
): Promise<UploadedPhoto> {
  const problem = obraPhotoFileError({ size: file.bytes.byteLength, type: file.type, name: file.name });
  if (problem) throw new Error(problem);
  const kind = detectPhotoKind(file.bytes);
  if (!kind) throw new Error(OBRA_PHOTO_ERRORS.invalidType);
  const clean = await deps.sanitize(file.bytes, kind);
  if (!clean) throw new Error(OBRA_PHOTO_ERRORS.malformed);

  const folderId = await ensurePhotosFolder(project, deps);
  const name = obraPhotoName(file.name, clean.kind, (deps.now ?? (() => new Date()))());
  const uploaded = await deps.drive.uploadResumable({
    name,
    parentId: folderId,
    mimeType: EXTENSION[clean.kind].mime,
    body: clean.bytes,
    size: clean.bytes.byteLength,
    fields: "id,name,mimeType,parents,size,modifiedTime,createdTime,webViewLink,iconLink,thumbnailLink",
  });
  return { file: uploaded, name };
}
