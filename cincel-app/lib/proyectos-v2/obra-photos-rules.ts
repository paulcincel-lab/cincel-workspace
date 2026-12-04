import { actionErrorCode, actionErrorText } from "@/lib/errors";

/** Client-safe rules of the Fotos de obra upload (no Google imports), shared by the dropzone and the action. */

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
  driveNotReady:
    "La carpeta del proyecto en Drive no está lista, así que no se pudo guardar la foto. Revisa la pestaña Archivos.",
  driveUnavailable: "No se pudo conectar con Drive. Pide a un administrador que lo revise en Ajustes › Google.",
  driveFailed: "Drive no pudo guardar la foto. Inténtalo de nuevo.",
} as const;

const GENERIC_UPLOAD_ERROR = "No se pudo subir la foto. Inténtalo de nuevo.";
const SPANISH_COPY: ReadonlySet<string> = new Set(Object.values(OBRA_PHOTO_ERRORS).filter((text) => !/^[A-Z_]+:/.test(text)));

/**
 * The plain-language reason a photo upload failed, for a toast or inline
 * message (#1233). Spanish copy of this module passes through, codes map
 * through `actionErrorText`, and anything else (a stripped production error,
 * a raw Drive message) becomes the generic sentence.
 */
export function obraPhotoErrorText(err: unknown): string {
  const message = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if (SPANISH_COPY.has(message)) return message;
  return actionErrorCode(err) ? actionErrorText(err, { entity: "project" }) : GENERIC_UPLOAD_ERROR;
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
