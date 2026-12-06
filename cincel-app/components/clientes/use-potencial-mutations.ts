"use client";

import { useCallback } from "react";
import { type QueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";

import { deleteProspectAction, restoreProspectAction } from "@/lib/actions/prospects-actions";
import {
  archivePotencialAction,
  createPotencialAction,
  unarchivePotencialAction,
  updatePotencialAction,
} from "@/lib/actions/potenciales-actions";
import { convertPotencialAction } from "@/lib/actions/clientes-actions";
import {
  POTENCIALES_COPY,
  POTENCIALES_KEY_PREFIX,
  POTENCIAL_UNDO_MS,
  removePotencial,
  restorePotencial,
} from "@/lib/clientes-v2/potenciales";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import type { PotencialDraft, PotencialRow, PotencialesPageData } from "@/lib/types/clientes-v2";

/**
 * The writes of Potenciales (#1271), all through `useActionMutation`. Delete,
 * archive and conversion take the row out of every cached
 * `qk.clientes.potenciales(f)` at once (KPIs in step) and put it back on
 * failure; delete and archive offer a 6 s "Deshacer" toast. Settling
 * invalidates the section, the tab counts, the Prospectos of Proyectos and,
 * for a conversion, the client and project lists.
 */

type Snapshot = Array<[QueryKey, PotencialesPageData | undefined]>;

function patchCaches(qc: QueryClient, fn: (data: PotencialesPageData) => PotencialesPageData): Snapshot {
  const snapshot = qc.getQueriesData<PotencialesPageData>({ queryKey: POTENCIALES_KEY_PREFIX });
  for (const [key, data] of snapshot) if (data) qc.setQueryData<PotencialesPageData>(key, fn(data));
  return snapshot;
}

async function optimisticPatch(qc: QueryClient, fn: (data: PotencialesPageData) => PotencialesPageData): Promise<Snapshot> {
  await qc.cancelQueries({ queryKey: POTENCIALES_KEY_PREFIX });
  return patchCaches(qc, fn);
}

function rollback(qc: QueryClient, snapshot: Snapshot): void {
  for (const [key, data] of snapshot) qc.setQueryData(key, data);
}

const SETTLE_KEYS: QueryKey[] = [
  POTENCIALES_KEY_PREFIX as unknown as QueryKey,
  qk.clientes.all as unknown as QueryKey,
  qk.proyectos.counts(),
  ["proyectos", "prospectos"],
];

export type UpdatePotencialVars = { id: string; patch: Partial<PotencialDraft> };
export type RemovePotencialVars = { row: PotencialRow; index: number };

/** `onFormError` shows the failure of the Registro rápido sheet inline instead of as a toast. */
export function usePotencialMutations(opts: { onFormError?: (text: string) => void } = {}) {
  const create = useActionMutation<PotencialDraft, PotencialRow>((draft) => createPotencialAction(draft), {
    errorContext: { entity: "project" },
    onFormError: opts.onFormError,
    successToast: POTENCIALES_COPY.sheet.saved,
    invalidate: SETTLE_KEYS,
  });

  const update = useActionMutation<UpdatePotencialVars, PotencialRow>((vars) => updatePotencialAction(vars), {
    errorContext: { entity: "project" },
    onFormError: opts.onFormError,
    successToast: POTENCIALES_COPY.sheet.updated,
    invalidate: SETTLE_KEYS,
  });

  const remove = useActionMutation<RemovePotencialVars, { id: string }, Snapshot>(
    ({ row }) => deleteProspectAction({ id: row.id }),
    {
      optimistic: { onMutate: (qc, vars) => optimisticPatch(qc, (d) => removePotencial(d, vars.row.id)), rollback },
      errorContext: { entity: "project" },
      invalidate: SETTLE_KEYS,
    },
  );

  const restore = useActionMutation<RemovePotencialVars, { id: string }, Snapshot>(
    ({ row }) => restoreProspectAction({ id: row.id }),
    {
      optimistic: {
        onMutate: (qc, vars) => optimisticPatch(qc, (d) => restorePotencial(d, vars.row, vars.index)),
        rollback,
      },
      errorContext: { entity: "project" },
      invalidate: SETTLE_KEYS,
    },
  );

  const archive = useActionMutation<RemovePotencialVars, { id: string }, Snapshot>(
    ({ row }) => archivePotencialAction({ id: row.id }),
    {
      optimistic: { onMutate: (qc, vars) => optimisticPatch(qc, (d) => removePotencial(d, vars.row.id)), rollback },
      errorContext: { entity: "project" },
      invalidate: SETTLE_KEYS,
    },
  );

  const unarchive = useActionMutation<RemovePotencialVars, { id: string }, Snapshot>(
    ({ row }) => unarchivePotencialAction({ id: row.id }),
    {
      optimistic: {
        onMutate: (qc, vars) => optimisticPatch(qc, (d) => restorePotencial(d, vars.row, vars.index)),
        rollback,
      },
      errorContext: { entity: "project" },
      invalidate: SETTLE_KEYS,
    },
  );

  const convert = useActionMutation<{ row: PotencialRow; clientId?: string | null }, { clientId: string }, Snapshot>(
    ({ row, clientId }) => convertPotencialAction({ id: row.id, clientId: clientId ?? null }),
    {
      optimistic: { onMutate: (qc, vars) => optimisticPatch(qc, (d) => removePotencial(d, vars.row.id)), rollback },
      errorContext: { entity: "cliente" },
      successToast: POTENCIALES_COPY.converted,
      invalidate: () => [...SETTLE_KEYS, qk.proyectos.list(), qk.shell.projects(), qk.catalog.projectOptions()],
    },
  );

  /** Deletes the row at once and offers Deshacer for 6 s. */
  const removeWithUndo = useCallback(
    (row: PotencialRow, index: number) => {
      remove.mutate(
        { row, index },
        {
          onSuccess: () => {
            toast(POTENCIALES_COPY.removed, {
              duration: POTENCIAL_UNDO_MS,
              action: { label: POTENCIALES_COPY.undo, onClick: () => restore.mutate({ row, index }) },
            });
          },
        },
      );
    },
    [remove, restore],
  );

  /** Archives the row at once and offers Deshacer for 6 s. */
  const archiveWithUndo = useCallback(
    (row: PotencialRow, index: number) => {
      archive.mutate(
        { row, index },
        {
          onSuccess: () => {
            toast(POTENCIALES_COPY.archived, {
              duration: POTENCIAL_UNDO_MS,
              action: { label: POTENCIALES_COPY.undo, onClick: () => unarchive.mutate({ row, index }) },
            });
          },
        },
      );
    },
    [archive, unarchive],
  );

  return { create, update, remove, restore, archive, unarchive, convert, removeWithUndo, archiveWithUndo };
}
