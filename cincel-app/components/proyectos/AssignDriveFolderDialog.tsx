"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderInput } from "lucide-react";
import { type FormEvent, useState } from "react";

import DrivePickerDialog from "@/components/recursos/DrivePickerDialog";
import { Alert, AlertDescription } from "@/components/ui/shadcn/alert";
import { Button } from "@/components/ui/shadcn/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/shadcn/dialog";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { assignProjectFolderAction, type AssignProjectFolderActionResult } from "@/lib/actions/projects-actions";
import { parseDriveFolderId } from "@/lib/google/drive-folder-url";
import { retryFolderKeys } from "@/lib/query/options/proyectos-archivos-clientes";

type Failure = Extract<AssignProjectFolderActionResult, { ok: false }>;

export const ASSIGN_FOLDER_INVALID_URL = "Pega el enlace de una carpeta de Google Drive.";

/** Inline copy for each refused assignment (#1297). */
export function assignFolderErrorText(failure: Pick<Failure, "error" | "serviceAccountEmail">): string {
  switch (failure.error) {
    case "forbidden":
      return "No tienes permiso para cambiar la carpeta del proyecto.";
    case "not_found":
      return "El proyecto ya no existe.";
    case "invalid_url":
      return ASSIGN_FOLDER_INVALID_URL;
    case "unreachable":
      return failure.serviceAccountEmail
        ? `Cincel no puede abrir esa carpeta. Compártela como editor con ${failure.serviceAccountEmail} e intenta de nuevo.`
        : "Cincel no puede abrir esa carpeta. Compártela con la cuenta de Google de Cincel e intenta de nuevo.";
    case "not_a_folder":
      return "Ese enlace no es de una carpeta, o la carpeta está en la papelera.";
    case "failed":
      return "Drive no pudo asignar la carpeta. Intenta de nuevo; si sigue igual, pide a un administrador que revise Ajustes › Google.";
  }
}

type Props = {
  projectId: string;
  /** Whether the project already shows a folder: the button reads "Cambiar carpeta" and the dialog warns. */
  hasFolder: boolean;
};

/**
 * Asignar carpeta de Drive (#1297, SOL-0002): a button and a dialog to make an
 * existing Drive folder the project's folder, by pasting its link or picking
 * it with "Elegir de Google Drive". Missing subfolders are created inside it.
 * Render it only for users with canEditProjectGeneral.
 */
export function AssignDriveFolderDialog({ projectId, hasFolder }: Props) {
  const [open, setOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [link, setLink] = useState("");
  const [pickedName, setPickedName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const qc = useQueryClient();

  const assign = useMutation({
    mutationFn: (folder: string) => assignProjectFolderAction(projectId, folder),
    onSuccess: (result) => {
      if (!result.ok) {
        setError(assignFolderErrorText(result));
        return;
      }
      for (const queryKey of retryFolderKeys(projectId)) void qc.invalidateQueries({ queryKey: [...queryKey] });
      close();
    },
    onError: () => setError(assignFolderErrorText({ error: "failed" })),
  });

  function close() {
    setOpen(false);
    setLink("");
    setPickedName(null);
    setError(null);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!parseDriveFolderId(link)) {
      setError(ASSIGN_FOLDER_INVALID_URL);
      return;
    }
    setError(null);
    assign.mutate(link);
  }

  const label = hasFolder ? "Cambiar carpeta" : "Asignar carpeta de Drive";
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <FolderInput aria-hidden />
        {label}
      </Button>
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{label}</DialogTitle>
              <DialogDescription>
                {hasFolder
                  ? "El proyecto usará esta carpeta en lugar de la actual. La carpeta anterior se queda en Drive."
                  : "El proyecto usará esta carpeta de Google Drive."}{" "}
                Las subcarpetas 01 Interno, 02 Cliente y 03 Del cliente se crean dentro si faltan.
              </DialogDescription>
            </DialogHeader>
            <FormField>
              <Label>Enlace de la carpeta</Label>
              <Input
                value={link}
                onChange={(event) => {
                  setLink(event.target.value);
                  setPickedName(null);
                }}
                placeholder="https://drive.google.com/drive/folders/…"
                aria-invalid={error === ASSIGN_FOLDER_INVALID_URL || undefined}
                autoComplete="off"
              />
            </FormField>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>
                Elegir de Google Drive
              </Button>
              {pickedName ? <span className="text-sm text-muted-foreground">Carpeta: {pickedName}</span> : null}
            </div>
            {error ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Cancelar
              </Button>
              <Button type="submit" disabled={assign.isPending || !link.trim()}>
                {assign.isPending ? "Asignando…" : "Asignar carpeta"}
              </Button>
            </DialogFooter>
          </form>
          {/* Inside the dialog, so the picker sheet opens as a nested dialog above it. */}
          <DrivePickerDialog
            open={pickerOpen}
            pickFolder
            onClose={() => setPickerOpen(false)}
            onPick={(entry) => {
              setLink(entry.webViewLink);
              setPickedName(entry.name);
              setError(null);
              setPickerOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
