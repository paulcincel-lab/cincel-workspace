/**
 * The folder id in what someone pastes into "Asignar carpeta de Drive"
 * (#1297): a folder link (`…/drive/folders/<id>`, also under `/drive/u/<n>/`
 * or a Shared Drive), an `open?id=<id>` link, or the bare id. Null when it
 * isn't one of those. Client-safe: no server imports.
 */

/** Drive ids are URL-safe base64: letters, digits, `-` and `_`. */
const DRIVE_ID = /^[A-Za-z0-9_-]{10,}$/;

export function parseDriveFolderId(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  if (DRIVE_ID.test(raw)) return raw;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== "drive.google.com") return null;

  const fromPath = /\/folders\/([^/?#]+)/.exec(url.pathname)?.[1];
  const id = fromPath ?? url.searchParams.get("id");
  return id && DRIVE_ID.test(id) ? id : null;
}
