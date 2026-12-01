import type { QueryClient } from "@tanstack/react-query";

import type { CellEdit, CellOption } from "@/components/widgets/editable-cell";
import { updateProspectAction } from "@/lib/actions/prospects-actions";
import {
  PROSPECTOS_KEY_PREFIX,
  PROSPECT_STAGE_SLOT,
  isTempProspect,
  patchProspect,
  type ProspectPatch,
} from "@/lib/proyectos-v2/prospectos";
import {
  PROSPECT_STAGES,
  PROSPECT_STAGE_LABEL,
  type ProspectRow,
  type ProspectStage,
  type ProspectosPageData,
} from "@/lib/types/proyectos-v2";
import type { ActionResult } from "@/lib/types/schedule";

/**
 * Inline edits of the Prospectos Analítico table (#1211): Estado and Próximo
 * paso. Each commit patches every cached `qk.proyectos.prospectos(f)` first
 * (the counts and the potential value follow), saves through
 * `updateProspectAction` and puts the cache back when the server refuses; the
 * table's `CellCommitProvider` invalidates the section on settle. A row still
 * being created is locked.
 */

export const PROSPECT_STAGE_LABEL_COLUMN = "Estado";
export const PROSPECT_NEXT_STEP_LABEL_COLUMN = "Próximo paso";
export const PROSPECT_SAVING_REASON = "Se está guardando el prospecto.";

export function prospectCanEdit(row: ProspectRow): true | string {
  return isTempProspect(row.id) ? PROSPECT_SAVING_REASON : true;
}

export const STAGE_OPTIONS: CellOption[] = PROSPECT_STAGES.map((stage) => ({
  value: stage,
  label: PROSPECT_STAGE_LABEL[stage],
  color: `var(--chart-${PROSPECT_STAGE_SLOT[stage]})`,
}));

async function saveOptimistic(
  qc: QueryClient,
  row: ProspectRow,
  patch: ProspectPatch,
  today: () => string,
): Promise<ActionResult<unknown>> {
  await qc.cancelQueries({ queryKey: PROSPECTOS_KEY_PREFIX });
  const before = qc.getQueriesData<ProspectosPageData>({ queryKey: PROSPECTOS_KEY_PREFIX });
  for (const [key, data] of before) if (data) qc.setQueryData(key, patchProspect(data, row.id, patch, today()));
  const restore = () => {
    for (const [key, data] of before) qc.setQueryData(key, data);
  };
  try {
    const result = await updateProspectAction({ id: row.id, patch });
    if (!result.ok) restore();
    return result;
  } catch (err) {
    restore();
    throw err;
  }
}

export function prospectCellEdits(qc: QueryClient, today: () => string): {
  stage: CellEdit<ProspectRow>;
  nextStep: CellEdit<ProspectRow>;
} {
  return {
    stage: {
      kind: "select",
      options: () => STAGE_OPTIONS,
      value: (row) => row.stage,
      commit: (row, v) => (v ? saveOptimistic(qc, row, { stage: v as ProspectStage }, today) : Promise.resolve({ ok: true, data: null })),
    },
    nextStep: {
      kind: "date",
      clearable: true,
      value: (row) => row.nextStepOn,
      commit: (row, v) => saveOptimistic(qc, row, { nextStepOn: v }, today),
    },
  };
}
