// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.hoisted(() => vi.fn());
const requireUser = vi.hoisted(() => vi.fn());
const capabilities = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/session", () => ({ requireCapabilityUser: requireUser }));
vi.mock("@/lib/auth/permissions", () => ({ resolveProjectsCapabilities: capabilities }));
vi.mock("@/lib/proyectos-v2/obra-photos-app", () => ({ uploadObraPhotoForProject: upload }));

import { OBRA_PHOTO_ERRORS } from "@/lib/proyectos-v2/obra-photos";

import { uploadObraPhotoAction } from "./project-photos-actions";

const PROJECT = "0b9a6f3e-5c2d-4d52-9a6e-1f2f6f2f3a11";
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

function form(fields: { projectId?: string; file?: File | string }): FormData {
  const f = new FormData();
  if (fields.projectId !== undefined) f.set("projectId", fields.projectId);
  if (fields.file !== undefined) f.set("file", fields.file);
  return f;
}
const photo = (name = "a.jpg", type = "image/jpeg") => new File([JPEG], name, { type });

beforeEach(() => {
  vi.clearAllMocks();
  requireUser.mockResolvedValue({ member: { id: "staff-1" } });
  capabilities.mockReturnValue({ canEditProjectGeneral: true });
  upload.mockResolvedValue({ driveFileId: "d1", name: "a.jpg", url: "/u", takenAt: null, isCover: false });
});

describe("uploadObraPhotoAction", () => {
  it("uploads for someone who can edit the project", async () => {
    const result = await uploadObraPhotoAction(form({ projectId: PROJECT, file: photo() }));
    expect(result).toEqual({ ok: true, data: expect.objectContaining({ driveFileId: "d1" }) });
    expect(upload).toHaveBeenCalledWith("staff-1", PROJECT, expect.objectContaining({ name: "a.jpg", type: "image/jpeg" }));
  });

  it("refuses a viewer without access and touches nothing", async () => {
    capabilities.mockReturnValue({ canEditProjectGeneral: false });
    const result = await uploadObraPhotoAction(form({ projectId: PROJECT, file: photo() }));
    expect(result).toEqual({ ok: false, error: OBRA_PHOTO_ERRORS.forbidden });
    expect(upload).not.toHaveBeenCalled();
  });

  it("rejects a bad project id, a missing file, a wrong type and an oversized file", async () => {
    expect(await uploadObraPhotoAction(form({ projectId: "nope", file: photo() }))).toEqual({
      ok: false,
      error: OBRA_PHOTO_ERRORS.invalid,
    });
    expect(await uploadObraPhotoAction(form({ projectId: PROJECT }))).toEqual({ ok: false, error: OBRA_PHOTO_ERRORS.malformed });
    expect(await uploadObraPhotoAction(form({ projectId: PROJECT, file: photo("a.pdf", "application/pdf") }))).toEqual({
      ok: false,
      error: OBRA_PHOTO_ERRORS.invalidType,
    });
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.jpg", { type: "image/jpeg" });
    expect(await uploadObraPhotoAction(form({ projectId: PROJECT, file: big }))).toEqual({
      ok: false,
      error: OBRA_PHOTO_ERRORS.tooLarge,
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it("turns Drive copy thrown by the upload into an ActionResult", async () => {
    upload.mockRejectedValue(new Error(OBRA_PHOTO_ERRORS.driveNotReady));
    expect(await uploadObraPhotoAction(form({ projectId: PROJECT, file: photo() }))).toEqual({
      ok: false,
      error: OBRA_PHOTO_ERRORS.driveNotReady,
    });
  });
});
