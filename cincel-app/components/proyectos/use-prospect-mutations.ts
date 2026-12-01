"use client";

import { useCallback } from "react";
import { type QueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  createProspectAction,
  deleteProspectAction,
  promoteProspectAction,
  restoreProspectAction,
  updateProspectAction,
} from "@/lib/actions/prospects-actions";
import { zonedIsoDate } from "@/lib/dates/zoned-formatters";
import {
  PROSPECTOS_KEY_PREFIX,
  PROSPECT_UNDO_MS,
  addProspect,
  patchProspect,
  removeProspect,
  replaceProspect,
  restoreProspect,
  tempProspectRow,
  type ProspectPatch,
} from "@/lib/proyectos-v2/prospectos";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { useGeneralSettings } from "@/lib/settings/use-general-settings";
import { useProspectosUi } from "@/lib/stores/prospectos-ui-store";
import { selectCurrentUser, useSessionStore } from "@/lib/stores/session-store";
import type { ProspectRow, ProspectosPageData } from "@/lib/types/proyectos-v2";

/**
 * The writes of the Prospectos section (#1211), all through `useActionMutation`
 * with an optimistic patch of every cached `qk.proyectos.prospectos(f)`: the
 * row, the counts and the potential value change at once, a failure puts the
 * cache back, and settling invalidates the section, the tab counts and the
 * portfolio (a promoted prospect shows in En proceso). Delete offers a 6 s
 * "Deshacer" toast (plan P4) that restores the row in place.
 */

type Snapshot = Array<[QueryKey, ProspectosPageData | undefined]>;

function patchCaches(qc: QueryClient, fn: (data: ProspectosPageData) => ProspectosPageData): Snapshot {
  const snapshot: Snapshot = qc.getQueriesData<ProspectosPageData>({ queryKey: PROSPECTOS_KEY_PREFIX });
  for (const [key, data] of snapshot) if (data) qc.setQueryData<ProspectosPageData>(key, fn(data));
  return snapshot;
}

async function optimisticPatch(qc: QueryClient, fn: (data: ProspectosPageData) => ProspectosPageData): Promise<Snapshot> {
  await qc.cancelQueries({ queryKey: PROSPECTOS_KEY_PREFIX });
  return patchCaches(qc, fn);
}

function rollback(qc: QueryClient, snapshot: Snapshot): void {
  for (const [key, data] of snapshot) qc.setQueryData(key, data);
}

const SETTLE_KEYS: QueryKey[] = [PROSPECTOS_KEY_PREFIX as unknown as QueryKey, qk.proyectos.counts()];

export type CreateProspectVars = {
  tempId: string;
  name: string;
  client: { id: string; name: string } | null;
  estimatedValueMxn: number | null;
};
export type UpdateProspectVars = { id: string; patch: ProspectPatch; display?: Partial<ProspectRow> };
export type PromoteProspectVars = { id: string; flowId?: string; startWorkflowId?: string | null };

export function useProspectMutations() {
  const { regional } = useGeneralSettings();
  const user = useSessionStore(selectCurrentUser);
  const markNew = useProspectosUi((s) => s.markNew);
  const today = () => zonedIsoDate(new Date(), regional.timeZone);

  const create = useActionMutation<CreateProspectVars, ProspectRow, Snapshot>(
    async (vars) =>
      createProspectAction({
        name: vars.name,
        clientId: vars.client?.id ?? null,
        estimatedValueMxn: vars.estimatedValueMxn,
      }),
    {
      optimistic: {
        onMutate: (client, vars) => {
          markNew(vars.tempId);
          const row = tempProspectRow({
            tempId: vars.tempId,
            name: vars.name,
            clientId: vars.client?.id ?? null,
            clientName: vars.client?.name ?? null,
            estimatedValueMxn: vars.estimatedValueMxn,
            managerId: user?.member.id ?? null,
            managerName: user?.member.name ?? null,
            now: new Date().toISOString(),
          });
          return optimisticPatch(client, (d) => addProspect(d, row, today()));
        },
        rollback,
      },
      setData: (client, row, vars) => {
        markNew(row.id);
        patchCaches(client, (d) => replaceProspect(d, vars.tempId, row, today()));
      },
      errorContext: { entity: "project" },
      invalidate: SETTLE_KEYS,
    },
  );

  const update = useActionMutation<UpdateProspectVars, ProspectRow, Snapshot>(
    ({ id, patch }) => updateProspectAction({ id, patch }),
    {
      optimistic: {
        onMutate: (client, vars) => optimisticPatch(client, (d) => patchProspect(d, vars.id, { ...vars.patch, ...vars.display }, today())),
        rollback,
      },
      setData: (client, row) => {
        patchCaches(client, (d) => replaceProspect(d, row.id, row, today()));
      },
      errorContext: { entity: "project" },
      invalidate: SETTLE_KEYS,
    },
  );

  const remove = useActionMutation<{ id: string }, { id: string }, Snapshot>((vars) => deleteProspectAction(vars), {
    optimistic: {
      onMutate: (client, vars) => optimisticPatch(client, (d) => removeProspect(d, vars.id, today())),
      rollback,
    },
    errorContext: { entity: "project" },
    invalidate: SETTLE_KEYS,
  });

  const restore = useActionMutation<{ row: ProspectRow; index: number }, { id: string }, Snapshot>(
    ({ row }) => restoreProspectAction({ id: row.id }),
    {
      optimistic: {
        onMutate: (client, vars) => optimisticPatch(client, (d) => restoreProspect(d, vars.row, vars.index, today())),
        rollback,
      },
      errorContext: { entity: "project" },
      invalidate: SETTLE_KEYS,
    },
  );

  const promote = useActionMutation<PromoteProspectVars, { id: string }, Snapshot>((vars) => promoteProspectAction(vars), {
    optimistic: {
      onMutate: (client, vars) => optimisticPatch(client, (d) => removeProspect(d, vars.id, today())),
      rollback,
    },
    errorContext: { entity: "project" },
    successToast: "Prospecto pasado a En proceso",
    invalidate: () => [...SETTLE_KEYS, qk.proyectos.list(), qk.shell.projects(), qk.catalog.projectOptions()],
  });

  /** Deletes the row at once and offers Deshacer for 6 s; Deshacer restores it where it was. */
  const removeWithUndo = useCallback(
    (row: ProspectRow, index: number) => {
      remove.mutate(
        { id: row.id },
        {
          onSuccess: () => {
            toast("Prospecto borrado", {
              duration: PROSPECT_UNDO_MS,
              action: { label: "Deshacer", onClick: () => restore.mutate({ row, index }) },
            });
          },
        },
      );
    },
    [remove, restore],
  );

  return { create, update, remove, restore, promote, removeWithUndo };
}
