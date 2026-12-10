import { beforeEach, describe, expect, it, vi } from "vitest";

const PROJECT = "55555555-5555-4555-8555-555555555555";
const FOLDER = "1AbCdEfGhIjKlMnOpQrStUvWxYz";
const LINK = `https://drive.google.com/drive/folders/${FOLDER}?usp=sharing`;

const caps = vi.hoisted(() => ({ canEditProjectGeneral: true }));
vi.mock("@/lib/auth/session", () => ({
  requireCapabilityUser: vi.fn(async () => ({ member: { id: "staff-1" }, access: "Arquitecto Senior" })),
}));
vi.mock("@/lib/auth/permissions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/auth/permissions")>()),
  resolveProjectsCapabilities: () => ({ canEditProjectGeneral: caps.canEditProjectGeneral }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

const folders = vi.hoisted(() => ({
  assignProjectFolderFromApp: vi.fn(),
  retryProjectFolders: vi.fn(),
  syncProjectFolders: vi.fn(),
  syncProjectFolderName: vi.fn(),
}));
vi.mock("@/lib/google/project-folders-app", () => folders);
vi.mock("@/lib/repositories/projects-repository", () => ({}));
const history = vi.hoisted(() => ({ recordChange: vi.fn(), recordChanges: vi.fn() }));
vi.mock("@/lib/repositories/history-repository", () => history);

import { assignProjectFolderAction } from "./projects-actions";

beforeEach(() => {
  vi.clearAllMocks();
  caps.canEditProjectGeneral = true;
});

describe("assignProjectFolderAction", () => {
  it("is forbidden without canEditProjectGeneral and never reaches Drive", async () => {
    caps.canEditProjectGeneral = false;
    expect(await assignProjectFolderAction(PROJECT, LINK)).toEqual({ ok: false, error: "forbidden" });
    expect(folders.assignProjectFolderFromApp).not.toHaveBeenCalled();
  });

  it("refuses a malformed project id or a link that isn't a Drive folder", async () => {
    expect(await assignProjectFolderAction("no-es-un-id", LINK)).toEqual({ ok: false, error: "not_found" });
    expect(await assignProjectFolderAction(PROJECT, "https://example.com/x")).toEqual({ ok: false, error: "invalid_url" });
    expect(folders.assignProjectFolderFromApp).not.toHaveBeenCalled();
  });

  it("assigns the folder id from the link and records the change with folder names", async () => {
    folders.assignProjectFolderFromApp.mockResolvedValue({
      status: "ready",
      folderName: "Obra Lomas",
      previousFolderId: "auto-root",
      previousFolderName: "P-01 · Casa Lomas",
    });
    expect(await assignProjectFolderAction(PROJECT, LINK)).toEqual({ ok: true, folderName: "Obra Lomas" });
    expect(folders.assignProjectFolderFromApp).toHaveBeenCalledWith(PROJECT, FOLDER);
    expect(history.recordChange).toHaveBeenCalledWith({
      entity: "project",
      entityId: PROJECT,
      actorId: "staff-1",
      field: "driveFolder",
      before: "P-01 · Casa Lomas",
      after: "Obra Lomas",
    });
  });

  it("records nothing when the same folder is assigned again", async () => {
    folders.assignProjectFolderFromApp.mockResolvedValue({
      status: "ready",
      folderName: "Obra Lomas",
      previousFolderId: FOLDER,
      previousFolderName: "Obra Lomas",
    });
    expect(await assignProjectFolderAction(PROJECT, FOLDER)).toEqual({ ok: true, folderName: "Obra Lomas" });
    expect(history.recordChange).not.toHaveBeenCalled();
  });

  it("passes on unreachable with the service account email, and maps the other refusals", async () => {
    folders.assignProjectFolderFromApp.mockResolvedValueOnce({ status: "unreachable", serviceAccountEmail: "sa@x.iam" });
    expect(await assignProjectFolderAction(PROJECT, LINK)).toEqual({
      ok: false,
      error: "unreachable",
      serviceAccountEmail: "sa@x.iam",
    });
    folders.assignProjectFolderFromApp.mockResolvedValueOnce({ status: "not_a_folder" });
    expect(await assignProjectFolderAction(PROJECT, LINK)).toEqual({ ok: false, error: "not_a_folder" });
    folders.assignProjectFolderFromApp.mockResolvedValueOnce({ status: "not_found" });
    expect(await assignProjectFolderAction(PROJECT, LINK)).toEqual({ ok: false, error: "not_found" });
    folders.assignProjectFolderFromApp.mockResolvedValueOnce({ status: "failed", error: "Rate limit" });
    expect(await assignProjectFolderAction(PROJECT, LINK)).toEqual({ ok: false, error: "failed" });
    expect(history.recordChange).not.toHaveBeenCalled();
  });
});
