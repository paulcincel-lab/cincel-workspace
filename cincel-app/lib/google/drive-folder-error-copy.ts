/**
 * Plain-language copy for the stored `drive_folder_error` (#1233). The column
 * keeps the technical detail for admins (Ajustes › Google); what people see
 * never carries an environment variable name or a raw Google message.
 */

export const DRIVE_FOLDER_ERROR_NOT_CONFIGURED =
  "Drive todavía no está configurado para crear carpetas. Pide a un administrador que lo revise en Ajustes › Google.";

export const DRIVE_FOLDER_ERROR_GENERIC =
  "Drive no pudo crear la carpeta del proyecto. Intenta de nuevo; si sigue igual, pide a un administrador que revise Ajustes › Google.";

const ENV_NAME = /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/;
const NOT_CONFIGURED = /no está configurado|no esta configurado|está desactivado|not configured/i;

/** The copy for a stored folder error, or null when there is none. */
export function driveFolderErrorText(error: string | null | undefined): string | null {
  const raw = error?.trim();
  if (!raw) return null;
  if (ENV_NAME.test(raw) || NOT_CONFIGURED.test(raw)) return DRIVE_FOLDER_ERROR_NOT_CONFIGURED;
  return DRIVE_FOLDER_ERROR_GENERIC;
}
