// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/actions/project-photos-actions", () => ({ uploadObraPhotoAction: upload }));
vi.mock("@/lib/actions/projects-actions", () => ({ setProjectCoverAction: vi.fn() }));

import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";
import { OBRA_PHOTO_ERRORS } from "@/lib/proyectos-v2/obra-photos-rules";

import { ObraPhotoUploader } from "./ObraPhotoUploader";

const PROJECT_ID = "00000000-0000-4000-8000-000000000001";

function pick(...files: File[]) {
  const input = document.querySelector("input[type=file]") as HTMLInputElement;
  fireEvent.change(input, { target: { files } });
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe("ObraPhotoUploader", () => {
  it("keeps a failed photo with the plain reason and retries it", async () => {
    upload.mockResolvedValueOnce({ ok: false, error: OBRA_PHOTO_ERRORS.driveNotReady });
    renderWithQueryClient(<ObraPhotoUploader projectId={PROJECT_ID} />, { client: createTestQueryClient() });

    pick(new File([new Uint8Array([1, 2, 3])], "obra.jpg", { type: "image/jpeg" }));
    expect(await screen.findByText(new RegExp(`No se subió obra.jpg. ${OBRA_PHOTO_ERRORS.driveNotReady.slice(0, 20)}`))).toBeTruthy();
    expect(toast.error).not.toHaveBeenCalled();

    upload.mockResolvedValueOnce({ ok: true, data: { driveFileId: "d1" } });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Foto subida"));
    expect(upload).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull());
  });
});
