"use client";

import { CalendarDays } from "lucide-react";
import type { ReactNode } from "react";

import { AreaBadge } from "@/components/v2/status/AreaBadge";
import type { TableRowAction } from "@/components/widgets/table-rows";
import { PROSPECT_STAGE_SLOT, formatShortDate } from "@/lib/proyectos-v2/prospectos";
import {
  PROJECT_KIND_LABEL,
  PROSPECT_STAGE_LABEL,
  type ProspectRow,
  type ProspectStage,
} from "@/lib/types/proyectos-v2";
import type { AnyCellEdit, CanEdit } from "@/components/widgets/editable-cell";

/**
 * Shared parts of the three Prospectos layouts (#1211). Markup that differs
 * per Estilo lives in `ProspectosVisualLayout`, `ProspectosEsencialLayout` and
 * `ProspectosAnaliticoLayout`; the Estado badge, the Próximo paso line, the
 * row menu entries and the props they all take live here.
 */

/** What every layout takes: the rows after the stage tile and search, and what a row can do. */
export type ProspectosLayoutProps = {
  rows: ProspectRow[];
  /** Rows before the filters: tells "no prospects yet" from "nothing matches". */
  totalCount: number;
  /** The quick-add line for the layout (a table row, or a card above the list). */
  quickAdd: (variant: "row" | "card", colSpan?: number) => ReactNode;
  /** Ids of the rows just added: they animate in. */
  recentIds: readonly string[];
  /** The menu entries of a row; empty for a row still being created. */
  actions(row: ProspectRow, index: number): TableRowAction[];
  /** Inline edits of the Analítico table's Estado and Próximo paso cells. */
  edits: { stage: AnyCellEdit<ProspectRow>; nextStep: AnyCellEdit<ProspectRow> };
  canEdit: CanEdit<ProspectRow>;
};

export const PROSPECTOS_COPY = {
  empty: "Todavía no hay prospectos",
  emptyHint: "Registra uno arriba: basta el nombre.",
  noMatch: "Ningún prospecto coincide con el filtro",
  columns: {
    project: "Proyecto",
    client: "Cliente",
    stage: "Estado",
    value: "Valor estimado",
    manager: "Responsable",
    activity: "Última actividad",
    nextStep: "Próximo paso",
    actions: "Acciones",
  },
  noNextStep: "Sin próximo paso",
  noClient: "Sin cliente",
  noManager: "Sin responsable",
  edit: "Editar",
  promote: "Pasar a En proceso",
  remove: "Borrar prospecto",
  quickAddHint: "Entra como En revisión · Enter para agregar",
} as const;

/** The Estado badge: the stage's chart color, always with its name. */
export function ProspectStageBadge({ stage }: { stage: ProspectStage }): ReactNode {
  return <AreaBadge name={PROSPECT_STAGE_LABEL[stage]} colorSlot={PROSPECT_STAGE_SLOT[stage]} tinted />;
}

/** "Residencial" or "" for a row without a kind. */
export function prospectKindLabel(row: ProspectRow): string {
  return row.projectKind ? PROJECT_KIND_LABEL[row.projectKind] : "";
}

/** Próximo paso: calendar icon, the date and the note. */
export function ProspectNextStep({ row }: { row: ProspectRow }): ReactNode {
  if (!row.nextStepOn && !row.nextStepNote) {
    return <span className="text-muted-foreground">{PROSPECTOS_COPY.noNextStep}</span>;
  }
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <CalendarDays aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="shrink-0 font-mono text-xs">{formatShortDate(row.nextStepOn)}</span>
      {row.nextStepNote ? <span className="truncate text-muted-foreground">{row.nextStepNote}</span> : null}
    </span>
  );
}

/** The row's ⋯ entries: Editar, Pasar a En proceso, Borrar prospecto (destructive, last). */
export function prospectActions(
  row: ProspectRow,
  handlers: { onEdit(row: ProspectRow): void; onPromote(row: ProspectRow): void; onDelete(row: ProspectRow): void },
): TableRowAction[] {
  return [
    { id: "edit", label: PROSPECTOS_COPY.edit, onSelect: () => handlers.onEdit(row) },
    { id: "promote", label: PROSPECTOS_COPY.promote, onSelect: () => handlers.onPromote(row) },
    { id: "delete", label: PROSPECTOS_COPY.remove, destructive: true, onSelect: () => handlers.onDelete(row) },
  ];
}
