// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Each `db.select()` chain resolves to the next queued result, in call order:
// group mappings, last Directory error, last Drive error, staff counts,
// staff without google_sub, project folder counts.
const results = vi.hoisted(() => ({ queue: [] as unknown[][] }));
vi.mock("@/lib/db/client", () => {
  const chain = (rows: unknown[]) => {
    const node: Record<string, unknown> = {};
    for (const step of ["from", "where", "groupBy", "orderBy", "limit"]) node[step] = () => node;
    node.then = (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(rows).then(resolve, reject);
    return node;
  };
  return { db: { select: () => chain(results.queue.shift() ?? []) } };
});

const drive = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@/lib/google/project-folders-app", () => ({ openServiceAccountDriveAdmin: drive.open }));

import { DriveAdminError, FOLDER_MIME_TYPE, type DriveAdmin } from "@/lib/google/drive-admin";

import { checkSharedDrive, directoryErrorMessage, loadGoogleHealth, parseDirectoryErrorReason } from "./google-health";

const notFound = () => new DriveAdminError("File not found", 404, "notFound");

function fakeDrive(overrides: Partial<DriveAdmin>): DriveAdmin {
  return overrides as DriveAdmin;
}

describe("checkSharedDrive", () => {
  it("names a Shared Drive the account can see", async () => {
    const getSharedDrive = vi.fn().mockResolvedValue({ id: "0A1", name: "Cincel Proyectos" });
    expect(await checkSharedDrive(fakeDrive({ getSharedDrive }), "0A1")).toEqual({ state: "shared_drive", name: "Cincel Proyectos" });
  });

  it("falls back to files.get and reports a folder", async () => {
    const drive = fakeDrive({
      getSharedDrive: vi.fn().mockRejectedValue(notFound()),
      get: vi.fn().mockResolvedValue({ id: "f1", name: "Proyectos", mimeType: FOLDER_MIME_TYPE }),
    });
    expect(await checkSharedDrive(drive, "f1")).toEqual({ state: "folder", name: "Proyectos" });
    expect(drive.get).toHaveBeenCalledWith("f1", "id,name,mimeType");
  });

  it("is not_found when both lookups answer 404, or the id is a plain file", async () => {
    const missing = fakeDrive({ getSharedDrive: vi.fn().mockRejectedValue(notFound()), get: vi.fn().mockRejectedValue(notFound()) });
    expect(await checkSharedDrive(missing, "x")).toEqual({ state: "not_found" });
    const file = fakeDrive({
      getSharedDrive: vi.fn().mockRejectedValue(notFound()),
      get: vi.fn().mockResolvedValue({ id: "d", name: "Doc", mimeType: "application/pdf" }),
    });
    expect(await checkSharedDrive(file, "d")).toEqual({ state: "not_found" });
  });

  it("is unavailable on any other failure", async () => {
    const down = fakeDrive({ getSharedDrive: vi.fn().mockRejectedValue(new DriveAdminError("boom", 500)) });
    expect(await checkSharedDrive(down, "x")).toEqual({ state: "unavailable" });
    const second = fakeDrive({ getSharedDrive: vi.fn().mockRejectedValue(notFound()), get: vi.fn().mockRejectedValue(new Error("network")) });
    expect(await checkSharedDrive(second, "x")).toEqual({ state: "unavailable" });
  });
});

const KEY = "ab".repeat(32);
const env = {
  GOOGLE_WORKSPACE_DOMAIN: " Cincel.Example ",
  GOOGLE_OAUTH_CLIENT_ID: "client-id",
  GOOGLE_OAUTH_CLIENT_SECRET: "client-secret-value",
  GOOGLE_SA_CLIENT_EMAIL: "sa@cincel.iam.gserviceaccount.com",
  GOOGLE_SA_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\nsecret\n-----END PRIVATE KEY-----",
  GOOGLE_SHARED_DRIVE_ID: "0AbcSharedDrive",
  TOKEN_ENCRYPTION_KEY: KEY,
};

describe("parseDirectoryErrorReason", () => {
  it("reads the kind and HTTP status", () => {
    expect(parseDirectoryErrorReason("http 403")).toEqual({ kind: "http", status: 403 });
    expect(parseDirectoryErrorReason("timeout")).toEqual({ kind: "timeout", status: null });
    expect(parseDirectoryErrorReason(null)).toEqual({ kind: "network", status: null });
  });

  it("gives a Spanish message per kind", () => {
    expect(directoryErrorMessage("http", 403)).toContain("403");
    expect(directoryErrorMessage("timeout", null)).toContain("a tiempo");
  });
});

describe("loadGoogleHealth", () => {
  beforeEach(() => {
    results.queue = [];
    drive.open.mockReset();
    drive.open.mockReturnValue(
      fakeDrive({ getSharedDrive: vi.fn().mockResolvedValue({ id: "0AbcSharedDrive", name: "Cincel Proyectos" }) }),
    );
  });

  it("returns every GoogleHealth field with the last Directory and Drive errors", async () => {
    const at = new Date("2026-11-03T10:00:00Z");
    results.queue = [
      [
        { kind: "role", n: 2 },
        { kind: "position", n: 3 },
      ],
      [{ kind: "group_mapping_error", reason: "http 403", at }],
      [{ message: "No se pudo crear la carpeta", at }],
      [{ active: 7, googleLinked: 4 }],
      [
        { id: "s-jorge", name: "Jorge", lastName: "Mena" },
        { id: "s-sofia", name: "Sofía", lastName: null },
        { id: "s-raul", name: "Raúl", lastName: "Ortega" },
      ],
      [
        { status: "pending", n: 2 },
        { status: "failed", n: 1 },
        { status: "ready", n: 21 },
      ],
    ];

    const health = await loadGoogleHealth(env);
    expect(health).toEqual({
      workspaceDomain: "cincel.example",
      oauthClientConfigured: true,
      groupMappingCount: 5,
      roleGroupMappingCount: 2,
      serviceAccountEmail: "sa@cincel.iam.gserviceaccount.com",
      sharedDriveId: "0AbcSharedDrive",
      sharedDriveCheck: { state: "shared_drive", name: "Cincel Proyectos" },
      tokenKeyConfigured: true,
      lastDirectoryError: {
        at: at.toISOString(),
        source: "group_mapping",
        kind: "http",
        status: 403,
        message: directoryErrorMessage("http", 403),
      },
      lastDriveError: { at: at.toISOString(), message: "No se pudo crear la carpeta" },
      googleLinkedStaff: 4,
      activeStaff: 7,
      pendingGoogleStaff: [
        { id: "s-jorge", name: "Jorge Mena" },
        { id: "s-sofia", name: "Sofía" },
        { id: "s-raul", name: "Raúl Ortega" },
      ],
      projectsWithoutFolder: 3,
      projectsWithFolder: 21,
    });
  });

  it("never exposes a key or secret", async () => {
    results.queue = [[], [], [], [{ active: 1, googleLinked: 0 }]];
    const json = JSON.stringify(await loadGoogleHealth(env));
    expect(json).not.toContain(KEY);
    expect(json).not.toContain("client-secret-value");
    expect(json).not.toContain("PRIVATE KEY");
  });

  it("is unavailable without a service account or with Google off, and null without an id", async () => {
    results.queue = [[], [], [], [{ active: 1, googleLinked: 0 }]];
    drive.open.mockReturnValue(null);
    expect((await loadGoogleHealth(env)).sharedDriveCheck).toEqual({ state: "unavailable" });
    results.queue = [[], [], [], [{ active: 1, googleLinked: 0 }]];
    expect((await loadGoogleHealth({ ...env, GOOGLE_FAKE: "1" })).sharedDriveCheck).toEqual({ state: "unavailable" });
    results.queue = [[], [], [], [{ active: 1, googleLinked: 0 }]];
    expect((await loadGoogleHealth({ ...env, GOOGLE_SHARED_DRIVE_ID: "" })).sharedDriveCheck).toBeNull();
  });

  it("flags missing domain, OAuth client and mappings", async () => {
    results.queue = [[], [], [], [{ active: 2, googleLinked: 0 }]];
    const health = await loadGoogleHealth({ GOOGLE_OAUTH_CLIENT_ID: "only-id", TOKEN_ENCRYPTION_KEY: "short" });
    expect(health).toMatchObject({
      workspaceDomain: null,
      oauthClientConfigured: false,
      groupMappingCount: 0,
      roleGroupMappingCount: 0,
      tokenKeyConfigured: false,
      lastDirectoryError: null,
      lastDriveError: null,
      googleLinkedStaff: 0,
      activeStaff: 2,
    });
  });
});
