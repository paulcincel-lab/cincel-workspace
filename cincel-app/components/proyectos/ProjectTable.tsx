"use client";

import type { ReactNode } from "react";
import Link from "next/link";

import { AvatarCircle } from "@/components/v2/status/PersonAvatar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import { RowActionsMenu, ROW_ACTIONS_HEADER } from "@/components/widgets/RowActionsMenu";
import type { TableRowAction } from "@/components/widgets/table-rows";
import { cn } from "@/lib/utils";

/** One column of the table: its header, an optional cell class and what a row shows in it. */
export type ProjectTableColumn<Row> = {
  key: string;
  header: string;
  /** Classes of the header and of every cell of the column (width, alignment). */
  className?: string;
  cell(row: Row): ReactNode;
};

export type ProjectTableProps<Row> = {
  /** The table's accessible name (its caption). */
  label: string;
  columns: readonly ProjectTableColumn<Row>[];
  rows: readonly Row[];
  getRowId(row: Row): string;
  /** The row's name, for its ⋯ menu ("Acciones de «…»"). */
  getRowLabel(row: Row): string;
  /** The row's ⋯ menu entries; an empty list hides the menu on that row. Without it the table has no actions column. */
  rowActions?(row: Row): TableRowAction[];
  /** Paused rows read dimmed. */
  isRowMuted?(row: Row): boolean;
  /** A click on the row (outside its links, buttons and menu), e.g. to open the record. The row's own link stays the keyboard path. */
  onRowClick?(row: Row): void;
};

/**
 * The one Proyectos table (En proceso and Terminados): a plain card with the
 * rows' cells in the order the caller gives, and the ⋯ menu as the last
 * column. The cells it shares (`ProjectCell`, `PersonCell`) sit below.
 */
export function ProjectTable<Row>({
  label,
  columns,
  rows,
  getRowId,
  getRowLabel,
  rowActions,
  isRowMuted,
  onRowClick,
}: ProjectTableProps<Row>): ReactNode {
  return (
    <div data-slot="project-table" className="overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-card)]">
      <Table className="text-[12.5px]">
        <caption className="sr-only">{label}</caption>
        <TableHeader>
          <TableRow className="bg-muted hover:bg-muted">
            {columns.map((column) => (
              <TableHead key={column.key} scope="col" className={column.className}>
                {column.header}
              </TableHead>
            ))}
            {rowActions ? (
              <TableHead scope="col" className="w-10">
                <span className="sr-only">{ROW_ACTIONS_HEADER}</span>
              </TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={getRowId(row)}
              data-row={getRowId(row)}
              className={cn("group/row", isRowMuted?.(row) && "opacity-60", onRowClick && "cursor-pointer")}
              onClick={
                onRowClick
                  ? (event) => {
                      if ((event.target as Element).closest("a, button, [role='menuitem']")) return;
                      onRowClick(row);
                    }
                  : undefined
              }
            >
              {columns.map((column) => (
                <TableCell key={column.key} className={column.className}>
                  {column.cell(row)}
                </TableCell>
              ))}
              {rowActions ? (
                <TableCell>
                  <RowActionsMenu rowLabel={getRowLabel(row)} actions={rowActions(row)} />
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** The Proyecto cell: photo (64 x 40), the name as a link to the project and the client under it. */
export function ProjectCell({
  id,
  name,
  client,
  coverUrl,
}: {
  id: string;
  name: string;
  client: string | null;
  coverUrl: string | null;
}): ReactNode {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ProjectThumb name={name} src={coverUrl} />
      <div className="flex min-w-0 flex-col">
        <Link href={`/proyectos/${id}`} title={name} className="truncate font-medium underline-offset-3 hover:underline">
          {name}
        </Link>
        {client ? (
          <span className="truncate text-xs text-muted-foreground" title={client}>
            {client}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** The Responsable cell: avatar and name, or a dash when nobody is assigned. */
export function PersonCell({ person }: { person: { id: string; name: string } | null }): ReactNode {
  if (!person) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <AvatarCircle id={person.id} name={person.name} size="sm" decorative />
      <span className="max-w-40 truncate">{person.name}</span>
    </span>
  );
}
