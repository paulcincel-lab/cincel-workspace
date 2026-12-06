"use client";

import { Plus } from "lucide-react";

import { AvatarCircle } from "@/components/v2/status/PersonAvatar";
import { RowActionsMenu } from "@/components/v2/table/RowActionsMenu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/shadcn/alert-dialog";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { FormField } from "@/components/ui/shadcn/form-field";
import { Label } from "@/components/ui/shadcn/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/shadcn/sheet";
import { Textarea } from "@/components/ui/shadcn/textarea";
import {
  addClienteNotaAction,
  deleteClienteNotaAction,
  updateClienteNotaAction,
} from "@/lib/actions/clientes-actions";
import { formatWorkspaceDate } from "@/lib/dates/zoned-formatters";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { useClienteNotasUi, type ClienteNotasSurface } from "@/lib/stores/cliente-notas-ui";
import { CLIENT_NOTE_MAX, type ClienteNota } from "@/lib/types/clientes-v2";

/**
 * Notas y seguimiento (#1276, D9): the follow-up log of a client. The Resumen
 * card shows the latest notes (the page passes 3) and the Notas tab all of
 * them, newest first, each with its author's avatar, name and date. Adding,
 * editing and deleting happen in a sheet and a confirmation; a write
 * invalidates the client's queries, so the page re-renders with fresh props.
 */
export type ClienteNotasProps = {
  clientId: string;
  /** The notes to show; the Resumen card passes the latest 3. */
  notes: ClienteNota[];
  total: number;
  variant: "card" | "tab";
  /** Card only: opens the Notas tab ("Ver todas"). */
  onViewAll?: () => void;
};

const NO_AUTHOR = "Sin autor";

/** "12 dic 2026" in the workspace time zone. */
function noteDate(iso: string): string {
  return formatWorkspaceDate(iso, { day: "numeric", month: "short", year: "numeric" })?.replace(/\./g, "") ?? "—";
}

function NotaItem({ note, surface }: { note: ClienteNota; surface: ClienteNotasSurface }) {
  const openEdit = useClienteNotasUi((s) => s.openEdit);
  const askDelete = useClienteNotasUi((s) => s.askDelete);
  const author = note.authorName ?? NO_AUTHOR;
  return (
    <li className="flex min-w-0 items-start gap-3">
      <AvatarCircle id={note.authorId} name={author} imageSrc={note.authorPhotoUrl ?? undefined} size="md" />
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-medium text-foreground">{author}</span>
          <span className="text-muted-foreground"> · {noteDate(note.createdAt)}</span>
        </p>
        <p className="mt-1 whitespace-pre-wrap text-sm text-foreground [overflow-wrap:anywhere]">{note.body}</p>
      </div>
      {note.canEdit ? (
        <RowActionsMenu
          row={note}
          actions={[
            { label: "Editar", onSelect: (n) => openEdit(surface, n.id, n.body) },
            { label: "Eliminar", variant: "destructive", separatorBefore: true, onSelect: (n) => askDelete(surface, n.id) },
          ]}
        />
      ) : null}
    </li>
  );
}

export function ClienteNotas({ clientId, notes, total, variant, onViewAll }: ClienteNotasProps) {
  const surface: ClienteNotasSurface = variant;
  const openNew = useClienteNotasUi((s) => s.openNew);
  const editor = useClienteNotasUi((s) => s.editor);
  const draft = useClienteNotasUi((s) => s.draft);
  const setDraft = useClienteNotasUi((s) => s.setDraft);
  const closeEditor = useClienteNotasUi((s) => s.closeEditor);
  const deleteTarget = useClienteNotasUi((s) => s.deleteTarget);
  const cancelDelete = useClienteNotasUi((s) => s.cancelDelete);

  const invalidate = [qk.clientes.ficha(clientId), qk.clientes.notas(clientId)];
  const add = useActionMutation(addClienteNotaAction, {
    invalidate,
    successToast: "Nota agregada.",
  });
  const update = useActionMutation(updateClienteNotaAction, {
    invalidate,
    successToast: "Nota actualizada.",
  });
  const remove = useActionMutation(deleteClienteNotaAction, {
    invalidate,
    successToast: "Nota eliminada.",
  });

  const editing = editor?.surface === surface ? editor : null;
  const body = draft.trim();
  const saving = add.isPending || update.isPending;
  const pendingDelete = deleteTarget?.surface === surface ? deleteTarget : null;

  function save() {
    if (!editing || body.length === 0) return;
    const done = { onSuccess: closeEditor };
    if (editing.noteId) update.mutate({ id: editing.noteId, body }, done);
    else add.mutate({ contactId: clientId, body }, done);
  }

  return (
    <Card data-slot="cliente-notas">
      <CardHeader>
        <CardTitle>Notas y seguimiento</CardTitle>
        <CardAction>
          <Button variant="outline" size="sm" onClick={() => openNew(surface)}>
            <Plus aria-hidden="true" />
            Agregar nota
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {notes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aún no hay notas de seguimiento.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {notes.map((note) => (
              <NotaItem key={note.id} note={note} surface={surface} />
            ))}
          </ul>
        )}
        {variant === "card" && onViewAll && total > notes.length ? (
          <Button variant="link" size="sm" className="self-start px-0" onClick={onViewAll}>
            Ver todas ({total})
          </Button>
        ) : null}
      </CardContent>

      <Sheet open={editing !== null} onOpenChange={(open) => (open ? undefined : closeEditor())}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>{editing?.noteId ? "Editar nota" : "Agregar nota"}</SheetTitle>
            <SheetDescription>La nota queda firmada con tu nombre y la fecha de hoy.</SheetDescription>
          </SheetHeader>
          <form
            className="flex flex-1 flex-col gap-4 px-4"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <FormField className="grid gap-1.5">
              <Label>Nota</Label>
              <Textarea
                rows={6}
                maxLength={CLIENT_NOTE_MAX}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {draft.length}/{CLIENT_NOTE_MAX}
              </p>
            </FormField>
            <SheetFooter className="flex-row justify-end gap-2 px-0">
              <Button type="button" variant="outline" onClick={closeEditor}>
                Cancelar
              </Button>
              <Button type="submit" disabled={body.length === 0 || saving}>
                {saving ? "Guardando…" : "Guardar nota"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => (open ? undefined : cancelDelete())}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar esta nota?</AlertDialogTitle>
            <AlertDialogDescription>La nota deja de mostrarse; el cambio queda en la bitácora del cliente.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              onClick={() => {
                if (!pendingDelete) return;
                remove.mutate({ id: pendingDelete.noteId }, { onSettled: cancelDelete });
              }}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
