// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";

const actions = vi.hoisted(() => ({ assignProjectFolderAction: vi.fn() }));
vi.mock("@/lib/actions/projects-actions", () => actions);
vi.mock("@/components/recursos/DrivePickerDialog", () => ({
  default: ({ open, onPick }: { open: boolean; onPick: (entry: { name: string; webViewLink: string }) => void }) =>
    open ? (
      <button type="button" onClick={() => onPick({ name: "Obra Lomas", webViewLink: "https://drive.google.com/drive/folders/picked1234567" })}>
        Usar esta carpeta
      </button>
    ) : null,
}));

import { qk } from "@/lib/query/keys";
import { createTestQueryClient, renderWithQueryClient } from "@/lib/query/test-utils";

import { ASSIGN_FOLDER_INVALID_URL, AssignDriveFolderDialog, assignFolderErrorText } from "./AssignDriveFolderDialog";

const PROJECT_ID = "22222222-2222-4222-8222-222222222222";

function renderDialog(hasFolder = true) {
  const client = createTestQueryClient();
  client.setQueryData(qk.proyectos.shell(PROJECT_ID), { seeded: true });
  const view = renderWithQueryClient(<AssignDriveFolderDialog projectId={PROJECT_ID} hasFolder={hasFolder} />, { client });
  return { ...view, client };
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe("AssignDriveFolderDialog", () => {
  it("reads Cambiar carpeta on a project with a folder and Asignar carpeta de Drive without one", () => {
    renderDialog(true);
    expect(screen.getByRole("button", { name: "Cambiar carpeta" })).toBeTruthy();
    cleanup();
    renderDialog(false);
    expect(screen.getByRole("button", { name: "Asignar carpeta de Drive" })).toBeTruthy();
  });

  it("refuses a link that isn't a Drive folder without calling the server", async () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar carpeta" }));
    fireEvent.change(await screen.findByLabelText("Enlace de la carpeta"), { target: { value: "https://example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Asignar carpeta" }));
    expect((await screen.findByRole("alert")).textContent).toBe(ASSIGN_FOLDER_INVALID_URL);
    expect(actions.assignProjectFolderAction).not.toHaveBeenCalled();
  });

  it("assigns the folder picked in Drive, invalidates the project keys and closes", async () => {
    actions.assignProjectFolderAction.mockResolvedValue({ ok: true, folderName: "Obra Lomas" });
    const { client } = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar carpeta" }));
    fireEvent.click(await screen.findByRole("button", { name: "Elegir de Google Drive" }));
    fireEvent.click(screen.getByRole("button", { name: "Usar esta carpeta" }));
    expect(screen.getByText("Carpeta: Obra Lomas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Asignar carpeta" }));

    await waitFor(() =>
      expect(actions.assignProjectFolderAction).toHaveBeenCalledWith(
        PROJECT_ID,
        "https://drive.google.com/drive/folders/picked1234567",
      ),
    );
    await waitFor(() => expect(client.getQueryState(qk.proyectos.shell(PROJECT_ID))?.isInvalidated).toBe(true));
    await waitFor(() => expect(screen.queryByLabelText("Enlace de la carpeta")).toBeNull());
  });

  it("explains an unreachable folder with the address to share it with, and stays open", async () => {
    actions.assignProjectFolderAction.mockResolvedValue({ ok: false, error: "unreachable", serviceAccountEmail: "sa@x.iam" });
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar carpeta" }));
    fireEvent.change(await screen.findByLabelText("Enlace de la carpeta"), {
      target: { value: "https://drive.google.com/drive/folders/abcdefghijkl" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Asignar carpeta" }));
    expect((await screen.findByRole("alert")).textContent).toContain("sa@x.iam");
    expect(screen.getByLabelText("Enlace de la carpeta")).toBeTruthy();
  });
});

describe("assignFolderErrorText", () => {
  it("has copy for every refusal, without a raw code", () => {
    for (const error of ["forbidden", "not_found", "invalid_url", "unreachable", "not_a_folder", "failed"] as const) {
      const text = assignFolderErrorText({ error });
      expect(text.length).toBeGreaterThan(10);
      expect(text).not.toContain(error);
    }
  });
});
