// @vitest-environment node
import { describe, expect, it } from "vitest";

import { DriveAdminError, FOLDER_MIME_TYPE, type DriveAdmin, type DriveFile, type ListOptions } from "@/lib/google/drive-admin";
import {
  assignProjectFolder,
  CLIENT_FOLDER_NAME,
  INBOUND_FOLDER_NAME,
  INTERNAL_FOLDER_NAME,
  ProjectNotFoundError,
  type ProjectFoldersDb,
} from "@/lib/google/project-folders";

const PROJECT_ID = "11111111-1111-4111-8111-111111111111";

type Row = Record<string, unknown> & { driveFolderId: string | null };

function row(overrides: Partial<Row> = {}): Row {
  return {
    id: PROJECT_ID,
    code: "P-01",
    name: "Casa Lomas",
    clientId: "client-1",
    driveFolderId: "auto-root",
    driveInternalFolderId: "auto-internal",
    driveClientFolderId: "auto-client",
    driveInboundFolderId: "auto-inbound",
    driveImportFolderId: "auto-import",
    coverDriveFileId: "cover-1",
    driveFolderStatus: "ready",
    driveFolderError: null,
    ...overrides,
  };
}

function fakeDb(project: Row | null) {
  const db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => (project ? [{ ...project }] : []) }) }) }),
    update: () => ({
      set: (values: Partial<Row>) => ({
        where: async () => {
          if (project) Object.assign(project, values);
        },
      }),
    }),
  };
  return db as unknown as ProjectFoldersDb;
}

function fakeDrive(seed: DriveFile[]) {
  const files = new Map(seed.map((f) => [f.id, f]));
  let next = 1;
  const drive = {
    async get(id: string) {
      const file = files.get(id);
      if (!file) throw new DriveAdminError("File not found", 404, "notFound");
      return file;
    },
    async createFolder(name: string, parentId: string) {
      const file: DriveFile = { id: `new-${next++}`, name, mimeType: FOLDER_MIME_TYPE, parents: [parentId] };
      files.set(file.id, file);
      return file;
    },
    async list(options: ListOptions = {}) {
      const name = /name = '((?:[^'\\]|\\.)*)'/.exec(options.q ?? "")?.[1];
      return { files: [...files.values()].filter((f) => f.parents?.includes(options.parentId ?? "") && f.name === name) };
    },
  };
  return { drive: drive as unknown as DriveAdmin, files };
}

const folder = (id: string, name: string, parent = "root"): DriveFile => ({ id, name, mimeType: FOLDER_MIME_TYPE, parents: [parent] });

describe("assignProjectFolder", () => {
  it("replaces an automatic folder: resets the old tree and cover, reuses subfolders by name, creates the missing ones", async () => {
    const project = row();
    const { drive, files } = fakeDrive([
      folder("auto-root", "P-01 · Casa Lomas"),
      folder("picked", "Casa Lomas (cliente)"),
      folder("picked-internal", INTERNAL_FOLDER_NAME, "picked"),
    ]);

    const result = await assignProjectFolder(fakeDb(project), drive, PROJECT_ID, "picked");

    expect(result).toMatchObject({
      status: "ready",
      folderName: "Casa Lomas (cliente)",
      previousFolderId: "auto-root",
      previousFolderName: "P-01 · Casa Lomas",
      created: 2,
    });
    expect(project).toMatchObject({
      driveFolderId: "picked",
      driveInternalFolderId: "picked-internal",
      driveImportFolderId: null,
      coverDriveFileId: null,
      driveFolderStatus: "ready",
      driveFolderError: null,
    });
    const created = [project.driveClientFolderId, project.driveInboundFolderId].map((id) => files.get(id as string));
    expect(created.map((f) => [f?.name, f?.parents])).toEqual([
      [CLIENT_FOLDER_NAME, ["picked"]],
      [INBOUND_FOLDER_NAME, ["picked"]],
    ]);
    // The old folder stays in Drive.
    expect(files.has("auto-root")).toBe(true);
  });

  it("assigns a folder to a project whose automatic folder failed", async () => {
    const project = row({
      driveFolderId: null,
      driveInternalFolderId: null,
      driveClientFolderId: null,
      driveInboundFolderId: null,
      driveImportFolderId: null,
      coverDriveFileId: null,
      driveFolderStatus: "failed",
      driveFolderError: "GOOGLE_SHARED_DRIVE_ID no está configurado",
    });
    const { drive } = fakeDrive([folder("picked", "Obra")]);

    const result = await assignProjectFolder(fakeDb(project), drive, PROJECT_ID, "picked");

    expect(result).toMatchObject({ status: "ready", previousFolderId: null, previousFolderName: null, created: 3 });
    expect(project).toMatchObject({ driveFolderId: "picked", driveFolderStatus: "ready", driveFolderError: null });
  });

  it("saves nothing when the folder can't be opened, is a file or is in the trash", async () => {
    const project = row();
    const before = { ...project };
    const { drive } = fakeDrive([
      { id: "doc", name: "Plano.pdf", mimeType: "application/pdf", parents: ["root"] },
      { ...folder("trashed", "Vieja"), trashed: true },
    ]);
    const db = fakeDb(project);

    expect(await assignProjectFolder(db, drive, PROJECT_ID, "missing")).toEqual({ status: "unreachable" });
    expect(await assignProjectFolder(db, drive, PROJECT_ID, "doc")).toEqual({ status: "not_a_folder" });
    expect(await assignProjectFolder(db, drive, PROJECT_ID, "trashed")).toEqual({ status: "not_a_folder" });
    expect(project).toEqual(before);
  });

  it("keeps the tree when the same folder is assigned again", async () => {
    const project = row();
    const { drive } = fakeDrive([folder("auto-root", "P-01 · Casa Lomas")]);

    const result = await assignProjectFolder(fakeDb(project), drive, PROJECT_ID, "auto-root");

    expect(result).toMatchObject({ status: "ready", previousFolderId: "auto-root", created: 0 });
    expect(project).toMatchObject({ driveInternalFolderId: "auto-internal", coverDriveFileId: "cover-1" });
  });

  it("returns other Drive errors as failed, and throws for an unknown project", async () => {
    const drive = {
      get: async () => {
        throw new DriveAdminError("Rate limit", 429, "rateLimitExceeded");
      },
    } as unknown as DriveAdmin;
    expect(await assignProjectFolder(fakeDb(row()), drive, PROJECT_ID, "picked")).toEqual({
      status: "failed",
      error: "Rate limit",
    });
    await expect(assignProjectFolder(fakeDb(null), drive, PROJECT_ID, "picked")).rejects.toBeInstanceOf(ProjectNotFoundError);
  });
});
