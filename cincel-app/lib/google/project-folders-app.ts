import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";

import { db } from "@/lib/db/client";
import { projects } from "@/lib/db/schema";
import { createDriveAdmin, DRIVE_SCOPE, type DriveAdmin } from "./drive-admin";
import { isGoogleFake } from "./fake";
import {
  assignProjectFolder,
  ensureProjectFolders,
  renameProjectFolder,
  type EnsureProjectFoldersResult,
  type ProjectFoldersDb,
  type RenameProjectFolderResult,
} from "./project-folders";
import { getServiceAccountTokenSource } from "./service-account";

/**
 * App side of the project folders: builds the service-account Drive client
 * from env and runs ensureProjectFolders / renameProjectFolder against the app
 * database. projects-actions calls these from `after()`, so they never throw:
 * every failure ends up in `drive_folder_status` / `drive_folder_error` and the
 * server log.
 *
 * Env: GOOGLE_SA_CLIENT_EMAIL, GOOGLE_SA_PRIVATE_KEY, GOOGLE_SHARED_DRIVE_ID.
 * With GOOGLE_FAKE=1 nothing reaches Drive and the project stays `pending`.
 */

export const DRIVE_NOT_CONFIGURED_ERROR =
  "Drive no está configurado (GOOGLE_SA_CLIENT_EMAIL / GOOGLE_SA_PRIVATE_KEY)";

export const DRIVE_DISABLED_ERROR = "Drive está desactivado (GOOGLE_FAKE=1)";

type Env = Record<string, string | undefined>;

export type ProjectDriveDeps = {
  db: ProjectFoldersDb;
  /** Null when the service account isn't configured. */
  openDrive: () => DriveAdmin | null;
  sharedDriveId: string;
  /** True skips Drive entirely (GOOGLE_FAKE=1). */
  skip: boolean;
};

/** The service-account Drive client, or null when its credentials are missing. */
export function openServiceAccountDriveAdmin(env: Env = process.env): DriveAdmin | null {
  const getAccessToken = getServiceAccountTokenSource([DRIVE_SCOPE], env);
  return getAccessToken ? createDriveAdmin({ getAccessToken }) : null;
}

export function projectDriveDepsFromEnv(env: Env = process.env): ProjectDriveDeps {
  return {
    db: db as unknown as ProjectFoldersDb,
    openDrive: () => openServiceAccountDriveAdmin(env),
    sharedDriveId: env.GOOGLE_SHARED_DRIVE_ID?.trim() ?? "",
    skip: isGoogleFake(env),
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

/**
 * Creates the project's folder and subfolders (or only what is missing). A
 * missing service account is recorded as `failed` like any Drive error.
 * Returns null when skipped.
 */
export async function syncProjectFolders(
  projectId: string,
  deps: ProjectDriveDeps = projectDriveDepsFromEnv(),
): Promise<EnsureProjectFoldersResult | null> {
  if (deps.skip) return null;
  try {
    const drive = deps.openDrive();
    if (!drive) {
      await deps.db
        .update(projects)
        .set({ driveFolderStatus: "failed", driveFolderError: DRIVE_NOT_CONFIGURED_ERROR })
        .where(eq(projects.id, projectId));
      return { status: "failed", error: DRIVE_NOT_CONFIGURED_ERROR };
    }
    const result = await ensureProjectFolders(deps.db, drive, projectId, deps.sharedDriveId);
    if (result.status === "failed") console.error(`[drive] project ${projectId} folders failed: ${result.error}`);
    return result;
  } catch (error) {
    console.error(`[drive] project ${projectId} folders failed: ${errorMessage(error)}`);
    return { status: "failed", error: errorMessage(error) };
  }
}

/**
 * Renames the project's folder after a name or code change. Best effort: a
 * failure goes to `drive_folder_error`, the status stays as it is. Returns null
 * when skipped or Drive isn't configured.
 */
export async function syncProjectFolderName(
  projectId: string,
  deps: ProjectDriveDeps = projectDriveDepsFromEnv(),
): Promise<RenameProjectFolderResult | null> {
  if (deps.skip) return null;
  try {
    const drive = deps.openDrive();
    if (!drive) return null;
    const result = await renameProjectFolder(deps.db, drive, projectId);
    if (result.status === "failed") console.error(`[drive] project ${projectId} rename failed: ${result.error}`);
    return result;
  } catch (error) {
    console.error(`[drive] project ${projectId} rename failed: ${errorMessage(error)}`);
    return { status: "failed", error: errorMessage(error) };
  }
}

export type RetryProjectFoldersResult =
  | { status: "ready" }
  | { status: "failed"; error: string }
  | { status: "not_found" };

/**
 * Reintentar carpeta (BE §A.6.1): runs the folder sync now for one project and
 * waits for it. Success clears `drive_folder_error`. A soft-deleted project is
 * `not_found`. With GOOGLE_FAKE=1 it reports `failed` without touching the row.
 */
export async function retryProjectFolders(
  projectId: string,
  deps: ProjectDriveDeps = projectDriveDepsFromEnv(),
): Promise<RetryProjectFoldersResult> {
  const [row] = await deps.db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
    .limit(1);
  if (!row) return { status: "not_found" };
  const result = await syncProjectFolders(projectId, deps);
  if (!result) return { status: "failed", error: DRIVE_DISABLED_ERROR };
  return result.status === "ready" ? { status: "ready" } : { status: "failed", error: result.error };
}

export type EnsureMissingProjectFoldersCounts = { created: number; failed: number; skipped: number };

/**
 * Crear carpetas faltantes (BE §A.6.1, §A.7): runs the folder sync, one project
 * at a time, for every live project whose `drive_folder_status` is `pending` or
 * `failed`. `created` counts projects that ended `ready` with at least one new
 * folder, `skipped` those that needed nothing (or every project when Drive is
 * off with GOOGLE_FAKE=1), `failed` the rest.
 */
export async function ensureMissingProjectFolders(
  deps: ProjectDriveDeps = projectDriveDepsFromEnv(),
): Promise<EnsureMissingProjectFoldersCounts> {
  const rows = await deps.db
    .select({ id: projects.id })
    .from(projects)
    .where(and(inArray(projects.driveFolderStatus, ["pending", "failed"]), isNull(projects.deletedAt)))
    .orderBy(asc(projects.createdAt));

  const counts: EnsureMissingProjectFoldersCounts = { created: 0, failed: 0, skipped: 0 };
  for (const { id } of rows) {
    const result = await syncProjectFolders(id, deps);
    if (!result) counts.skipped += 1;
    else if (result.status === "failed") counts.failed += 1;
    else if (result.created > 0) counts.created += 1;
    else counts.skipped += 1;
  }
  return counts;
}

export type AssignProjectFolderAppResult =
  | { status: "ready"; folderName: string; previousFolderId: string | null; previousFolderName: string | null }
  | { status: "unreachable"; serviceAccountEmail: string | null }
  | { status: "not_a_folder" }
  | { status: "failed"; error: string }
  | { status: "not_found" };

/**
 * Asignar carpeta de Drive (#1297): checks the folder with the app's service
 * account and makes it the project's folder (see assignProjectFolder). A
 * soft-deleted project is `not_found`. Drive off (GOOGLE_FAKE=1) or a missing
 * service account is `failed`, with nothing saved. `unreachable` carries the
 * service account's email, the address the folder has to be shared with.
 */
export async function assignProjectFolderFromApp(
  projectId: string,
  folderId: string,
  deps: ProjectDriveDeps = projectDriveDepsFromEnv(),
  env: Env = process.env,
): Promise<AssignProjectFolderAppResult> {
  const [row] = await deps.db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), isNull(projects.deletedAt)))
    .limit(1);
  if (!row) return { status: "not_found" };
  if (deps.skip) return { status: "failed", error: DRIVE_DISABLED_ERROR };
  const drive = deps.openDrive();
  if (!drive) return { status: "failed", error: DRIVE_NOT_CONFIGURED_ERROR };
  try {
    const result = await assignProjectFolder(deps.db, drive, projectId, folderId);
    if (result.status === "ready") {
      const { folderName, previousFolderId, previousFolderName } = result;
      return { status: "ready", folderName, previousFolderId, previousFolderName };
    }
    if (result.status === "unreachable") {
      return { status: "unreachable", serviceAccountEmail: env.GOOGLE_SA_CLIENT_EMAIL?.trim() || null };
    }
    if (result.status === "failed") console.error(`[drive] project ${projectId} assign folder failed: ${result.error}`);
    return result;
  } catch (error) {
    console.error(`[drive] project ${projectId} assign folder failed: ${errorMessage(error)}`);
    return { status: "failed", error: errorMessage(error) };
  }
}
