"use client";

import { useState } from "react";
import { Button } from "@/components/ui/shadcn/button";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/shadcn/sheet";
import DriveBrowser, { type DriveBrowserEntry } from "@/components/recursos/DriveBrowser";
import { useDriveStatus } from "@/lib/google/use-drive-status";

export type DrivePickerEntry = DriveBrowserEntry;

type Props = {
  open: boolean;
  onClose: () => void;
  onPick: (entry: DrivePickerEntry) => void;
  /** Starting folder; when omitted the server's GOOGLE_DRIVE_ROOT_FOLDER_ID is used. */
  rootFolderId?: string;
  /** Search text the browser starts with. */
  initialQuery?: string;
  /**
   * Picks the open folder instead of a file ("Usar esta carpeta"): open a
   * folder, then confirm. `onPick` gets it as a folder entry.
   */
  pickFolder?: boolean;
};

/** The open folder as a picker entry (folder mode). */
export function folderPickerEntry(folder: { id: string; name: string }): DrivePickerEntry {
  return {
    id: folder.id,
    name: folder.name,
    mimeType: "application/vnd.google-apps.folder",
    iconLink: null,
    thumbnailLink: null,
    webViewLink: `https://drive.google.com/drive/folders/${encodeURIComponent(folder.id)}`,
    modifiedTime: null,
    isFolder: true,
  };
}

/**
 * "Elegir de Google Drive": the Drive browser in a sheet. It lists only while
 * the sheet is open and the Drive picker is configured (`useDriveStatus()`).
 */
export default function DrivePickerDialog({ open, onClose, onPick, rootFolderId, initialQuery, pickFolder = false }: Props) {
  const [selected, setSelected] = useState<DrivePickerEntry | null>(null);
  const [openFolder, setOpenFolder] = useState<{ id: string; name: string } | null>(null);
  const { configured } = useDriveStatus();

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <SheetContent className="w-[720px] max-w-[720px]" showCloseButton={false}>
        <SheetHeader className="flex-row items-center justify-between space-y-0 border-b border-border p-4">
          <SheetTitle className="text-base font-semibold">
            {pickFolder ? "Elegir carpeta de Google Drive" : "Elegir de Google Drive"}
          </SheetTitle>
          <Button variant="outline" size="sm" onClick={onClose}>
            Cerrar
          </Button>
        </SheetHeader>

        <DriveBrowser
          key={initialQuery ?? ""}
          defaultSearch={initialQuery}
          active={open && configured}
          rootFolderId={rootFolderId}
          selectedId={selected?.id ?? null}
          onFileClick={pickFolder ? undefined : setSelected}
          onFileDoubleClick={pickFolder ? undefined : onPick}
          onNavigate={() => setSelected(null)}
          onFolderChange={pickFolder ? setOpenFolder : undefined}
        />

        <SheetFooter className="mt-0 flex-row items-center justify-between border-t border-border p-4">
          {pickFolder ? (
            <>
              <span className="truncate text-sm text-muted-foreground">
                {openFolder ? `Carpeta: ${openFolder.name}` : "Abre la carpeta que quieres usar"}
              </span>
              <Button disabled={!openFolder} onClick={() => openFolder && onPick(folderPickerEntry(openFolder))}>
                Usar esta carpeta
              </Button>
            </>
          ) : (
            <>
              <span className="truncate text-sm text-muted-foreground">
                {selected ? `Seleccionado: ${selected.name}` : "Selecciona un archivo"}
              </span>
              <Button disabled={!selected} onClick={() => selected && onPick(selected)}>
                Usar este archivo
              </Button>
            </>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
