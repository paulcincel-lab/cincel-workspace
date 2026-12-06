/**
 * Documentos del cliente (#1274, D8): a read-only list of the files in the
 * "02 Cliente" Drive folder of each of the client's projects, newest first.
 * The service-account Drive client is passed in, so this is testable without
 * Google; `documentos-app.ts` wires the real one. Listings are cached per
 * folder for 5 minutes in process (bounded, oldest out first).
 */
import { FOLDER_MIME_TYPE, type DriveAdmin } from "@/lib/google/drive-admin";
import type { ClienteDocumento } from "@/lib/types/clientes-v2";

export const CLIENT_DOCS_CACHE_TTL_MS = 5 * 60_000;
export const CLIENT_DOCS_CACHE_MAX_ENTRIES = 500;
/** Most files shown on the client page. */
export const CLIENT_DOCS_MAX = 100;
export const CLIENT_DOCS_FIELDS = "id,name,mimeType,modifiedTime,webViewLink";

const SHORTCUT_MIME_TYPE = "application/vnd.google-apps.shortcut";

export type ClienteDocsProject = { id: string; name: string; clientFolderId: string | null };

export type ClienteDocsListerOptions = {
  /** The service-account Drive client; null when it isn't configured. */
  getDrive: () => Pick<DriveAdmin, "listAll"> | null;
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
};

export type ClienteDocsLister = {
  /** The files, newest first; null when Drive is not available or every folder failed. */
  list(projects: readonly ClienteDocsProject[]): Promise<ClienteDocumento[] | null>;
  clearCache(): void;
};

type RawFile = { id: string; name: string; mimeType: string | null; modifiedTime: string; webViewLink: string | null };

export function createClienteDocsLister(options: ClienteDocsListerOptions): ClienteDocsLister {
  const ttlMs = options.ttlMs ?? CLIENT_DOCS_CACHE_TTL_MS;
  const maxEntries = options.maxEntries ?? CLIENT_DOCS_CACHE_MAX_ENTRIES;
  const now = options.now ?? Date.now;
  const cache = new Map<string, { expiresAt: number; value: Promise<RawFile[]> }>();

  async function fetchFolder(folderId: string): Promise<RawFile[]> {
    const drive = options.getDrive();
    if (!drive) throw new Error("drive-unavailable");
    const files = await drive.listAll({
      parentId: folderId,
      q: `mimeType != '${FOLDER_MIME_TYPE}' and mimeType != '${SHORTCUT_MIME_TYPE}'`,
      fields: CLIENT_DOCS_FIELDS,
      orderBy: "modifiedTime desc",
    });
    return files
      .filter((f) => f.id && f.mimeType !== FOLDER_MIME_TYPE && f.mimeType !== SHORTCUT_MIME_TYPE)
      .map((f) => ({
        id: f.id,
        name: f.name,
        mimeType: f.mimeType ?? null,
        modifiedTime: f.modifiedTime ?? "",
        webViewLink: f.webViewLink ?? null,
      }));
  }

  function cached(folderId: string): Promise<RawFile[]> {
    const at = now();
    const hit = cache.get(folderId);
    if (hit && hit.expiresAt > at) {
      cache.delete(folderId);
      cache.set(folderId, hit);
      return hit.value;
    }
    if (hit) cache.delete(folderId);
    const value = fetchFolder(folderId);
    cache.set(folderId, { expiresAt: at + ttlMs, value });
    // Only successful listings stay cached; a Drive error is retried next time.
    value.catch(() => {
      if (cache.get(folderId)?.value === value) cache.delete(folderId);
    });
    while (cache.size > maxEntries) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    return value;
  }

  return {
    async list(projects) {
      const withFolder = projects.filter((p): p is ClienteDocsProject & { clientFolderId: string } => Boolean(p.clientFolderId));
      // No project has a "02 Cliente" folder yet: nothing to list, and nothing is wrong.
      if (withFolder.length === 0) return [];
      if (!options.getDrive()) return null;
      const settled = await Promise.allSettled(withFolder.map((p) => cached(p.clientFolderId)));
      if (settled.every((s) => s.status === "rejected")) return null;
      const docs: ClienteDocumento[] = [];
      settled.forEach((result, i) => {
        if (result.status !== "fulfilled") return;
        const project = withFolder[i]!;
        for (const f of result.value) {
          docs.push({
            driveFileId: f.id,
            name: f.name,
            mimeType: f.mimeType,
            projectId: project.id,
            projectName: project.name,
            modifiedAt: f.modifiedTime,
            webViewLink: f.webViewLink,
          });
        }
      });
      docs.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt) || a.name.localeCompare(b.name, "es"));
      return docs.slice(0, CLIENT_DOCS_MAX);
    },
    clearCache() {
      cache.clear();
    },
  };
}
