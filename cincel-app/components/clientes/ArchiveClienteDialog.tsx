"use client";

import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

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
import { archiveClientAction } from "@/lib/actions/clientes-actions";
import { archiveDescription, archiveTitle } from "@/lib/clientes-v2/archivados";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { clienteArchivePreviewOptions } from "@/lib/query/options/clientes-v2";

export type ArchiveClienteDialogProps = {
  /** The client to archive; null keeps the dialog closed. */
  client: { id: string; name: string } | null;
  onOpenChange(open: boolean): void;
  /** Called after the client was archived (the client page goes back to the list). */
  onArchived?(client: { id: string; name: string }): void;
};

/** What archiving touches: the three sections and their counts, the client page and the client pickers. */
export function archiveInvalidations(id: string) {
  return [qk.clientes.all, qk.clientes.ficha(id), qk.catalog.contacts(), qk.personas.counts()] as const;
}

/**
 * The archive confirmation (#1272, D4): says how many projects en curso the
 * client has (they stay as they are) and archives on confirm. Shared by the
 * clients table and the client page. The count is read when the dialog opens.
 */
export function ArchiveClienteDialog({ client, onOpenChange, onArchived }: ArchiveClienteDialogProps): ReactNode {
  const id = client?.id ?? null;
  const preview = useQuery({ ...clienteArchivePreviewOptions(id ?? ""), enabled: id !== null });
  const archive = useActionMutation<{ id: string }, { id: string }>((vars) => archiveClientAction(vars), {
    invalidate: ({ id: clientId }) => archiveInvalidations(clientId),
  });

  function handleConfirm() {
    if (!client) return;
    const target = client;
    archive.mutate(
      { id: target.id },
      {
        onSuccess: () => {
          toast.success(`«${target.name}» se archivó`);
          onOpenChange(false);
          onArchived?.(target);
        },
      },
    );
  }

  return (
    <AlertDialog open={client !== null} onOpenChange={(next) => onOpenChange(next)}>
      <AlertDialogContent data-slot="archive-cliente">
        <AlertDialogHeader>
          <AlertDialogTitle>{client ? archiveTitle(client.name) : "Archivar cliente"}</AlertDialogTitle>
          <AlertDialogDescription>
            {preview.isPending ? "Revisando sus proyectos…" : archiveDescription(preview.data?.inProgress ?? 0)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction disabled={archive.isPending || preview.isPending} onClick={handleConfirm}>
            Archivar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
