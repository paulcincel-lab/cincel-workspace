// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";

vi.mock("@/lib/google/use-drive-status", () => ({ useDriveStatus: () => ({ configured: true }) }));
vi.mock("@/components/recursos/DriveBrowser", () => ({
  default: ({ onFolderChange }: { onFolderChange?: (folder: { id: string; name: string } | null) => void }) => (
    <button type="button" onClick={() => onFolderChange?.({ id: "folder-1", name: "Obras" })}>
      Abrir Obras
    </button>
  ),
}));

import { renderWithQueryClient } from "@/lib/query/test-utils";

import DrivePickerDialog, { folderPickerEntry } from "./DrivePickerDialog";

afterEach(() => cleanup());

describe("DrivePickerDialog in folder mode (#1297)", () => {
  it("picks the open folder with Usar esta carpeta", () => {
    const onPick = vi.fn();
    renderWithQueryClient(<DrivePickerDialog open pickFolder onClose={vi.fn()} onPick={onPick} />);

    expect(screen.getByText("Elegir carpeta de Google Drive")).toBeTruthy();
    const use = screen.getByRole("button", { name: "Usar esta carpeta" }) as HTMLButtonElement;
    expect(use.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Abrir Obras" }));
    expect(screen.getByText("Carpeta: Obras")).toBeTruthy();
    fireEvent.click(use);
    expect(onPick).toHaveBeenCalledWith(folderPickerEntry({ id: "folder-1", name: "Obras" }));
    expect(folderPickerEntry({ id: "folder-1", name: "Obras" })).toMatchObject({
      isFolder: true,
      webViewLink: "https://drive.google.com/drive/folders/folder-1",
    });
  });
});
