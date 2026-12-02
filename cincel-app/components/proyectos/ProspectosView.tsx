"use client";

import type { ReactNode } from "react";

import { EmptyState } from "@/components/shell/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { EditableCell } from "@/components/widgets/EditableCell";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import {
  PROSPECTOS_COPY,
  ProspectNextStep,
  ProspectStageBadge,
  prospectKindLabel,
  type ProspectosLayoutProps,
} from "@/components/widgets/prospectos-parts";
import { RowActionsMenu, ROW_ACTIONS_HEADER } from "@/components/widgets/RowActionsMenu";
import {
  PROSPECT_NEXT_STEP_LABEL_COLUMN,
  PROSPECT_STAGE_LABEL_COLUMN,
} from "@/components/widgets/prospect-cell-edits";
import { CellGridContext, GRID_CELL_CLASS, useCellGrid } from "@/components/widgets/use-cell-grid";
import { cellEditState } from "@/components/widgets/editable-cell";
import { formatProspectValue, formatShortDate } from "@/lib/proyectos-v2/prospectos";
import { cn } from "@/lib/utils";

export type ProspectosViewProps = ProspectosLayoutProps;

/**
 * The one Prospectos table (Proyectos has a single experience): Proyecto,
 * Cliente, Estado, Valor estimado, Responsable, Última actividad, Próximo
 * paso and row actions. The first row is the quick-add line; Estado and
 * Próximo paso are editable cells (a keyboard grid); the ⋯ menu edits,
 * promotes or deletes with an undo toast. Rows are not links: a prospect has
 * no project view.
 */
export function ProspectosView(props: ProspectosViewProps): ReactNode {
  const { rows, totalCount, recentIds, actions, edits, canEdit } = props;
  const grid = useCellGrid(true);
  const c = PROSPECTOS_COPY.columns;
  const columnCount = 8;

  return (
    <CellGridContext.Provider value={grid.api}>
      <div
        {...grid.rootProps}
        data-slot="prospectos-table"
        className="overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-card)]"
      >
        <Table role="grid" className="text-[12.5px]">
          <caption className="sr-only">Prospectos</caption>
          <TableHeader>
            <TableRow className="bg-muted hover:bg-muted">
              <TableHead className="min-w-56">{c.project}</TableHead>
              <TableHead>{c.client}</TableHead>
              <TableHead>{c.stage}</TableHead>
              <TableHead className="text-right">{c.value}</TableHead>
              <TableHead>{c.manager}</TableHead>
              <TableHead>{c.activity}</TableHead>
              <TableHead className="min-w-48">{c.nextStep}</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">{ROW_ACTIONS_HEADER}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {props.quickAdd(columnCount)}
            {rows.map((row, index) => {
              const state = (column: "stage" | "nextStep") => cellEditState(row, edits[column], canEdit).state;
              return (
                <TableRow
                  key={row.id}
                  data-prospect-id={row.id}
                  className={cn("group/row", recentIds.includes(row.id) && "row-new")}
                >
                  <TableCell>
                    <div className="flex min-w-0 items-center gap-3">
                      <ProjectThumb name={row.name} src={row.coverUrl} />
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-semibold text-foreground">{row.name}</span>
                        {prospectKindLabel(row) ? (
                          <span className="truncate text-xs text-muted-foreground">{prospectKindLabel(row)}</span>
                        ) : null}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{row.clientName ?? <span className="text-muted-foreground">{PROSPECTOS_COPY.noClient}</span>}</TableCell>
                  <TableCell
                    className={GRID_CELL_CLASS}
                    {...grid.cellProps(row.id, "stage", state("stage"))}
                  >
                    <EditableCell
                      row={row}
                      rowId={row.id}
                      columnKey="stage"
                      edit={edits.stage}
                      canEdit={canEdit}
                      label={PROSPECT_STAGE_LABEL_COLUMN}
                    >
                      <ProspectStageBadge stage={row.stage} />
                    </EditableCell>
                  </TableCell>
                  <TableCell className="text-right font-mono">{formatProspectValue(row.estimatedValueMxn)}</TableCell>
                  <TableCell>{row.managerName ?? <span className="text-muted-foreground">{PROSPECTOS_COPY.noManager}</span>}</TableCell>
                  <TableCell>
                    <div className="flex min-w-0 flex-col">
                      <span className="font-mono text-xs">{formatShortDate(row.lastActivityAt)}</span>
                      {row.lastActivityText ? (
                        <span className="max-w-48 truncate text-xs text-muted-foreground">{row.lastActivityText}</span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell
                    className={GRID_CELL_CLASS}
                    {...grid.cellProps(row.id, "nextStep", state("nextStep"))}
                  >
                    <EditableCell
                      row={row}
                      rowId={row.id}
                      columnKey="nextStep"
                      edit={edits.nextStep}
                      canEdit={canEdit}
                      label={PROSPECT_NEXT_STEP_LABEL_COLUMN}
                    >
                      <ProspectNextStep row={row} />
                    </EditableCell>
                  </TableCell>
                  <TableCell>
                    <RowActionsMenu rowLabel={row.name} actions={actions(row, index)} />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {rows.length === 0 ? (
          <EmptyState
            title={totalCount === 0 ? PROSPECTOS_COPY.empty : PROSPECTOS_COPY.noMatch}
            description={totalCount === 0 ? PROSPECTOS_COPY.emptyHint : undefined}
          />
        ) : null}
      </div>
    </CellGridContext.Provider>
  );
}
