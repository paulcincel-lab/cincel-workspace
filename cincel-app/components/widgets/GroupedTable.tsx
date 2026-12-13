"use client";

import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpRight, ChevronDown, ChevronRight } from "lucide-react";

import { EmptyState, type EmptyStateProps } from "@/components/shell/EmptyState";
import { ErrorState } from "@/components/shell/ErrorState";
import { LoadingSkeleton } from "@/components/shell/LoadingSkeleton";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button, buttonVariants } from "@/components/ui/shadcn/button";
import { EditableCell } from "@/components/widgets/EditableCell";
import { ROW_ACTIONS_HEADER, ROW_ACTIONS_WIDTH, RowActionsMenu, rowDeleteKeyDown } from "@/components/widgets/RowActionsMenu";
import { OPEN_TASK_LABEL, cellEditState } from "@/components/widgets/editable-cell";
import { SELECT_ROW_LABEL, loadMoreText, type TableRowActionsProps, type TableSelectionProps } from "@/components/widgets/table-rows";
import {
  HeaderSelectCheckbox,
  SELECT_CELL_CLASS,
  SelectCheckbox,
  useTableSelection,
  type TableSelection,
} from "@/components/widgets/table-selection";
import {
  HEAT_CELL_CLASS,
  columnAlign,
  columnMono,
  computeTotals,
  formatCell,
  formatTotal,
  heatLevel,
  rowId,
  visibleColumns,
  type HeatLevel,
} from "@/components/widgets/record-table-format";
import { mergeRootRefs, useColumnResize, type ColumnResize } from "@/components/widgets/table-column-resize";
import {
  CellGridContext,
  GRID_CELL_CLASS,
  GRID_GROUP_ATTR,
  GRID_ROW_CLASS,
  useCellGrid,
  type UseCellGrid,
} from "@/components/widgets/use-cell-grid";
import type { RecordColumn } from "@/lib/types/widgets";
import { SELECT_COLUMN_WIDTH } from "@/lib/ui/table-widths";
import { cn } from "@/lib/utils";

/**
 * Analítico grouped table (ADR 0005, frames `Main`, `Analitico-Vencidas`,
 * `Proyectos-Analitico`): one card per top group, a second collapsible level
 * (e.g. project → etapa), metrics in each group header, heat cells, footer
 * totals, "Ir a" anchors and a totals bar under the last card. `layout:
 * "table"` puts every top group in one table instead (group rows, one
 * `tfoot` from `footerRow`).
 *
 * Expansion is uncontrolled by default (`defaultExpanded`) or controlled with
 * `expanded` + `onExpandedChange`; `onGroupExpand` fires on each expand so
 * pages can lazy-load rows (a group whose `rows` is undefined shows skeleton
 * rows until they arrive). Rows come sorted by the caller.
 *
 * Columns with `edit` (#1024) make the tables one keyboard grid
 * (`use-cell-grid`): their cells open `CellEditor` on click, Enter or F2, and
 * a row whose group changes after a save moves there and flashes once. A
 * first column with `edit` edits on click; its open icon and ⌘/Ctrl-click
 * follow `rowHref`. Without editable columns nothing changes.
 */
export type HeatRule = { key: string; warnAt: number; critAt: number; direction?: "above" | "below" };
export type GroupMetric = {
  key: string;
  label?: string;
  value: string;
  tone?: "default" | "muted" | "destructive" | "warning" | "success";
  pill?: boolean;
  /** Top group header: the label before the value ("Vencidas **7**") instead of after it. */
  labelFirst?: boolean;
};
export type GroupFooter = "auto" | Record<string, string | number>;
export type Group<Row> = {
  id: string;
  label: string;
  color?: string;
  caption?: string;
  metrics: GroupMetric[];
  rows?: Row[];
  children?: Group<Row>[];
  footer?: GroupFooter;
  quickAdd?: ReactNode;
  loading?: boolean;
  hasMore?: boolean;
  /** Rows still to load after these: "Cargar más (12 restantes)" (#1051). */
  remaining?: number;
  hidden?: boolean;
  /** "table" layout: no group row; the rows are always shown (a flat list, #1042). */
  headless?: boolean;
};
/**
 * Expandable rows (#1042): a chevron in the first cell toggles a full-width
 * row under the row with `render(row)` (e.g. a project's tasks). The caller
 * keeps which rows are open.
 */
export type RowDetail<Row> = {
  isOpen(row: Row): boolean;
  onToggle(row: Row): void;
  /** The toggle's accessible name, e.g. "Tareas de «Casa Lomas»". */
  label(row: Row): string;
  /** Full-width content under the open row (left out with `rows`). */
  render?(row: Row): ReactNode;
  /** Rows that get a toggle (default: every row), e.g. tasks with subtasks. */
  hasDetail?(row: Row): boolean;
  /**
   * Nested rows (#1048): the open row's children as rows of this same table
   * (same columns, editable cells and keyboard grid), indented with a lighter
   * style and without a toggle of their own; undefined while they load.
   */
  rows?(row: Row): Row[] | undefined;
  /** `<tr>`s after the nested rows, e.g. the "+ Subtarea…" quick-add row. */
  after?(row: Row): ReactNode;
  /** Screen-reader text of a nested row, e.g. "subtarea de «Diseño»". */
  nestedLabel?(child: Row, parent: Row): string;
};
export type GroupAnchor = { groupId: string; label: string; count: number; tone?: "destructive" | "muted" };
export type GroupedTableProps<Row extends Record<string, unknown>> = {
  label: string;
  /**
   * Resizable columns (#1125): the table's id for the remembered widths
   * (`tareas-analitico`, `mi-espacio-analitico`, …). Without it the columns
   * keep their widths and no handle shows.
   */
  tableId?: string;
  columns: RecordColumn<Row>[];
  groups: Group<Row>[];
  totals?: { label: string; summary: string };
  /**
   * "cards" (default): one card per top group. "table": one card and one
   * table, each top group a collapsible group row (`tr id={group id}`) over
   * its rows, `footerRow` as the table's `tfoot` (frame `Proyectos-Analitico`).
   */
  layout?: "cards" | "table";
  /** "table" layout: the footer cell of each column (preformatted strings, or numbers in the column's format). */
  footerRow?: Record<string, string | number>;
  anchors?: GroupAnchor[];
  anchorsCaption?: string;
  /** "Expandir todo" / "Contraer todo" above the groups (default true); false when the page has its own. */
  toggleAll?: boolean;
  /** More controls in the row above the groups, before "Expandir todo" (e.g. "Expandir subtareas", #1048). */
  toolbar?: ReactNode;
  defaultExpanded?: boolean | string[];
  expanded?: string[];
  onExpandedChange?(ids: string[]): void;
  heat?: HeatRule[];
  getRowId?(row: Row, index: number): string;
  renderCell?(columnKey: string, row: Row): ReactNode | undefined;
  rowHref?(row: Row): string | null;
  isRowNew?(row: Row): boolean;
  isRowMuted?(row: Row): boolean;
  onGroupExpand?(groupId: string): void;
  onLoadMore?(groupId: string): void;
  loading?: boolean;
  error?: { title?: string; onRetry?(): void };
  emptyState?: EmptyStateProps;
  /** Column keys whose header is a sort button (`aria-sort`); the caller sorts the rows. */
  sortable?: string[];
  sort?: { key: string; direction: "asc" | "desc" } | null;
  onSortChange?(key: string): void;
  /** Expandable rows: see `RowDetail`. */
  rowDetail?: RowDetail<Row>;
} & TableSelectionProps<Row> &
  TableRowActionsProps<Row>;

/** `aria-sort` of a header under the current sort. */
export function ariaSortOf(
  key: string,
  sort: GroupedTableProps<Record<string, unknown>>["sort"],
): "ascending" | "descending" | "none" {
  if (!sort || sort.key !== key) return "none";
  return sort.direction === "asc" ? "ascending" : "descending";
}

/** Heat level of a cell under its rule. */
export type { HeatLevel };

export const GROUPED_TABLE_EMPTY_TITLE = "No hay resultados";
export const EXPAND_ALL_LABEL = "Expandir todo";
export const COLLAPSE_ALL_LABEL = "Contraer todo";
export const LOAD_MORE_LABEL = "Cargar más";
export const NEW_ROW_LABEL = "Nueva";
export const ANCHORS_LABEL = "Ir a";

const SKELETON_ROWS = 3;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Visible groups (not `hidden`) with their visible children. */
function visibleGroups<Row>(groups: Group<Row>[]): Group<Row>[] {
  return groups
    .filter((group) => !group.hidden)
    .map((group) => (group.children ? { ...group, children: visibleGroups(group.children) } : group));
}

/** The rows of a group and of all its descendants, in order. */
function leafRows<Row>(group: Group<Row>): Row[] {
  return [...(group.rows ?? []), ...(group.children ?? []).flatMap(leafRows)];
}

/** Every id of both levels, each top group before its children. */
function allIds<Row>(groups: Group<Row>[]): string[] {
  return groups.flatMap((group) => [group.id, ...allIds(group.children ?? [])]);
}

function findGroup<Row>(groups: Group<Row>[], id: string): Group<Row> | undefined {
  for (const group of groups) {
    if (group.id === id) return group;
    const child = findGroup(group.children ?? [], id);
    if (child) return child;
  }
  return undefined;
}

/** A DOM-safe id from a prefix and a group id. */
function domId(prefix: string, id: string): string {
  return `${prefix}-${id.replace(/[^A-Za-z0-9_-]/g, "_")}`;
}

/** Section id of a top group (the "Ir a" anchor target). */
export function groupAnchorId(groupId: string): string {
  // The group id itself (made DOM-safe): pages link to their groups by id.
  return groupId.replace(/[^A-Za-z0-9_-]/g, "_");
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION_QUERY).matches;
  } catch {
    return false;
  }
}

/** Narrow column after the checkbox with the "Abrir tarea" link (#1311), in px. */
const OPEN_COLUMN_WIDTH = 40;
const OPEN_COLUMN_KEY = "__abrir";
export const OPEN_COLUMN_HEADER = "Abrir";

/** Every row id of the groups (and their children, and the open nested rows), in the order the table shows them. */
function orderedRowIds<Row>(
  groups: Group<Row>[],
  idOf: (row: Row, index: number) => string,
  detail?: RowDetail<Row>,
  selectable?: (row: Row) => boolean,
): string[] {
  return groups.flatMap((group) => [
    ...(group.rows ?? []).flatMap((row, index) => [
      ...(selectable && !selectable(row) ? [] : [idOf(row, index)]),
      ...(detail?.rows && hasRowDetail(detail, row) && detail.isOpen(row) ? (detail.rows(row) ?? []).map((child, i) => idOf(child, i)) : []),
    ]),
    ...orderedRowIds(group.children ?? [], idOf, detail, selectable),
  ]);
}

function hasRowDetail<Row>(detail: RowDetail<Row>, row: Row): boolean {
  return detail.hasDetail?.(row) ?? true;
}

/** ← / → on the first cell of a row with nested rows (#1048): → opens them, ← closes them. */
function nestedToggleKeyDown(event: KeyboardEvent<HTMLElement>, onToggle: () => void, open: boolean) {
  if (event.target !== event.currentTarget || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  if ((event.key === "ArrowRight" && !open) || (event.key === "ArrowLeft" && open)) {
    event.preventDefault();
    event.stopPropagation();
    onToggle();
  }
}

/** ← on the first cell of a nested row goes back to its parent's first cell. */
function nestedParentKeyDown(event: KeyboardEvent<HTMLElement>, parentId: string, columnKey: string) {
  if (event.target !== event.currentTarget || event.key !== "ArrowLeft" || event.altKey || event.metaKey || event.ctrlKey) return;
  const root = event.currentTarget.closest("table");
  const parent = Array.from(root?.querySelectorAll<HTMLElement>("[data-grid-cell]") ?? []).find(
    (cell) => cell.dataset.cellRow === parentId && cell.dataset.cellColumn === columnKey,
  );
  if (!parent) return;
  event.preventDefault();
  event.stopPropagation();
  parent.focus({ preventScroll: true });
}

/** The checkbox, open and row-actions columns outside the data columns (not resizable), for the `<colgroup>`. */
function colgroupOptions(ctx: { selectable: boolean; openColumn: boolean; trail: number }) {
  return {
    select: ctx.selectable,
    open: ctx.openColumn,
    actions: ctx.trail > 0,
    actionsWidth: ROW_ACTIONS_WIDTH,
    selectWidth: SELECT_COLUMN_WIDTH,
    openWidth: OPEN_COLUMN_WIDTH,
  };
}

function hasChildren<Row>(group: Group<Row>): boolean {
  return (group.children?.length ?? 0) > 0;
}

/** True when a group still waits for its rows (loading, or lazy rows not given yet). */
function isPending<Row>(group: Group<Row>): boolean {
  return group.loading === true || (group.rows === undefined && !hasChildren(group));
}

const METRIC_TEXT: Record<NonNullable<GroupMetric["tone"]>, string> = {
  default: "text-foreground",
  muted: "text-muted-foreground",
  destructive: "text-destructive",
  warning: "text-warning-ink",
  success: "text-success",
};

const METRIC_BADGE: Record<NonNullable<GroupMetric["tone"]>, "warning" | "destructive" | "success" | "secondary"> = {
  default: "secondary",
  muted: "secondary",
  destructive: "destructive",
  warning: "warning",
  success: "success",
};

function metricText(metric: GroupMetric): string {
  return metric.label ? `${metric.value} ${metric.label}` : metric.value;
}

/** Top group header metrics: values in `<b>`, pills as `Badge`. */
function TopMetrics({ metrics }: { metrics: GroupMetric[] }) {
  if (metrics.length === 0) return null;
  return (
    <span data-slot="group-metrics" className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[12.5px] text-foreground-soft">
      {metrics.map((metric) =>
        metric.pill ? (
          <Badge key={metric.key} variant={METRIC_BADGE[metric.tone ?? "default"]} data-metric={metric.key}>
            {metricText(metric)}
          </Badge>
        ) : (
          <span key={metric.key} data-metric={metric.key}>
            {metric.labelFirst && metric.label ? `${metric.label} ` : null}
            <b className={cn("font-semibold", METRIC_TEXT[metric.tone ?? "default"])}>{metric.value}</b>
            {!metric.labelFirst && metric.label ? ` ${metric.label}` : null}
          </span>
        ),
      )}
    </span>
  );
}

/** Second-level metrics joined by " · ", destructive parts in `destructive`. */
function ChildMetrics({ metrics }: { metrics: GroupMetric[] }) {
  if (metrics.length === 0) return null;
  return (
    <span data-slot="group-metrics" className="font-mono font-normal text-foreground-soft">
      {metrics.map((metric, index) => (
        <Fragment key={metric.key}>
          {index > 0 ? " · " : null}
          <span data-metric={metric.key} className={metric.tone === "destructive" ? "text-destructive" : undefined}>
            {metricText(metric)}
          </span>
        </Fragment>
      ))}
    </span>
  );
}


/** The props the rows read. Rows are memoized, so `ctx` only changes when one of these does. */
type RowProps<Row extends Record<string, unknown>> = Pick<
  GroupedTableProps<Row>,
  "renderCell" | "rowHref" | "isRowNew" | "isRowMuted" | "getRowId" | "heat" | "isRowSelectable" | "getRowLabel" | "rowActions"
>;

/**
 * What every row shares. Built with `useMemo`: callbacks that act on the
 * latest props (toggle, delete, load more) go through refs, so a change of
 * selection or of open groups doesn't make it a new object (#1312). The
 * per-row state (selected, open) is passed to each row as primitives.
 */
type Ctx<Row extends Record<string, unknown>> = {
  props: RowProps<Row>;
  columns: RecordColumn[];
  /** The keyboard grid's cell attributes, when a column is editable. */
  cellProps: UseCellGrid["cellProps"] | null;
  /** The row checkboxes (#1040). */
  selectable: boolean;
  /** The "Abrir tarea" column (#1311): `rowHref` and editable cells. */
  openColumn: boolean;
  hasRowDelete: boolean;
  /** Columns before and after the data columns. */
  lead: number;
  trail: number;
  idOf(row: Row, index: number): string;
  toggleSelect(id: string, range: boolean): void;
  toggleGroup(id: string): void;
  toggleDetail(row: Row): void;
  deleteRow(row: Row): void;
  loadMore(groupId: string): void;
};

/** What the header rows and the cards need and the rows don't: it may change on every selection. */
type View<Row extends Record<string, unknown>> = {
  props: GroupedTableProps<Row>;
  selection: TableSelection;
  resize: ColumnResize;
};

/** Enter / Space toggle (handled here so the key never also fires a click). */
function headerKeyDown(event: KeyboardEvent<HTMLButtonElement>, toggle: () => void) {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  toggle();
}

function isMonoColumn(column: RecordColumn): boolean {
  return columnMono(column, "analitico") || column.format === "date";
}

function cellClass(column: RecordColumn, first: boolean, heat: HeatLevel): string {
  const numeric = columnAlign(column) === "right";
  return cn(
    "border-b border-border px-3 py-[7px] whitespace-nowrap group-hover/row:bg-muted/50 group-data-[selected]/row:bg-muted",
    first && "pl-10",
    numeric ? "text-right tabular-nums" : "overflow-hidden text-ellipsis",
    isMonoColumn(column) && "font-mono",
    heat && HEAT_CELL_CLASS[heat],
  );
}

/** The `<thead>` row: sortable headers are buttons with `aria-sort`; `badge` draws a pill after the label. */
function HeaderRow<Row extends Record<string, unknown>>({
  ctx,
  view,
  rowIds = [],
}: {
  ctx: Ctx<Row>;
  view: View<Row>;
  rowIds?: readonly string[];
}) {
  const { props, selection, resize } = view;
  return (
    <tr>
      {selection.enabled ? (
        <th scope="col" data-slot="row-select-head" className={cn("border-b bg-muted py-2 text-left", SELECT_CELL_CLASS)}>
          <HeaderSelectCheckbox selection={selection} ids={rowIds} />
        </th>
      ) : null}
      {ctx.openColumn ? (
        <th scope="col" data-slot="row-open-head" style={{ width: OPEN_COLUMN_WIDTH }} className="border-b bg-muted px-1 py-2">
          <span className="sr-only">{OPEN_COLUMN_HEADER}</span>
        </th>
      ) : null}
      {ctx.columns.map((column, index) => {
        const sortable = props.sortable?.includes(column.key) ?? false;
        const label = (
          <>
            {column.label}
            {column.badge ? (
              <Badge variant="secondary" className="ml-1.5 px-1.5 py-px font-mono text-[10px] tracking-[.08em]">
                {column.badge}
              </Badge>
            ) : null}
          </>
        );
        return (
          <th
            key={column.key}
            scope="col"
            data-column-key={column.key}
            className={cn(
              "relative border-b bg-muted px-3 py-2 font-mono text-[11px] font-medium tracking-[.08em] whitespace-nowrap text-muted-foreground uppercase",
              index === 0 && "pl-10",
              columnAlign(column) === "right" ? "text-right" : "text-left",
            )}
            aria-sort={sortable ? ariaSortOf(column.key, props.sort) : undefined}
            // The handle's own label must not become part of the header's name.
            aria-label={resize.resizable ? [column.label, column.badge].filter(Boolean).join(" ") : undefined}
          >
            {sortable ? (
              <button
                type="button"
                onClick={() => props.onSortChange?.(column.key)}
                className="inline-flex items-center gap-1 uppercase outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                {label}
                {props.sort?.key === column.key ? (
                  props.sort.direction === "asc" ? (
                    <ArrowUp aria-hidden="true" className="size-3" />
                  ) : (
                    <ArrowDown aria-hidden="true" className="size-3" />
                  )
                ) : null}
              </button>
            ) : (
              label
            )}
            {resize.handle(column)}
          </th>
        );
      })}
      {ctx.trail > 0 ? (
        <th scope="col" data-slot="row-actions-head" style={{ width: ROW_ACTIONS_WIDTH }} className="border-b bg-muted px-1 py-2">
          <span className="sr-only">{ROW_ACTIONS_HEADER}</span>
        </th>
      ) : null}
    </tr>
  );
}

/** A `tfoot` row from totals per column (first column indented like the rows). */
function FooterCells<Row extends Record<string, unknown>>({
  ctx,
  totals,
  slot,
}: {
  ctx: Ctx<Row>;
  totals: Record<string, string | number>;
  slot: string;
}) {
  return (
    <tr data-slot={slot}>
      {ctx.selectable ? <td className="bg-muted" /> : null}
      {ctx.openColumn ? <td className="bg-muted" /> : null}
      {ctx.columns.map((column, index) => (
        <td
          key={column.key}
          data-column={column.key}
          className={cn(
            "bg-muted px-3 py-2 text-[12.5px] font-semibold whitespace-nowrap",
            index === 0 && "pl-10",
            columnAlign(column) === "right" && "text-right tabular-nums",
            index !== 0 && isMonoColumn(column) && "font-mono",
          )}
        >
          {formatTotal(column, totals)}
        </td>
      ))}
      {ctx.trail > 0 ? <td className="bg-muted" /> : null}
    </tr>
  );
}

type LeafRowProps<Row extends Record<string, unknown>> = {
  ctx: Ctx<Row>;
  row: Row;
  index: number;
  groupId: string;
  /** Primitives, so that a change in one row re-renders only that row (#1312). */
  selected: boolean;
  /** A nested row (#1048) under this parent: indented, lighter, no toggle of its own. */
  parentId?: string;
  /** Screen-reader text of a nested row, e.g. "subtarea de «Diseño»". */
  nestedText?: string;
  /** The row has expandable detail (toggle button) with this accessible name. */
  toggleLabel?: string;
  detailOpen?: boolean;
  /** The detail is nested rows of this table (← / → toggle it). */
  nestedMode?: boolean;
  controls?: string;
};

function LeafRowView<Row extends Record<string, unknown>>({
  ctx,
  row,
  index,
  groupId,
  selected,
  parentId,
  nestedText,
  toggleLabel,
  detailOpen = false,
  nestedMode = false,
  controls,
}: LeafRowProps<Row>) {
  const { props, columns, cellProps } = ctx;
  const nested = parentId !== undefined;
  const hasToggle = toggleLabel !== undefined;
  const isNew = props.isRowNew?.(row) ?? false;
  const muted = props.isRowMuted?.(row) ?? false;
  const id = ctx.idOf(row, index);
  const rowLink = props.rowHref?.(row) ?? null;
  return (
    <tr
      id={nested ? domId("subfila", id) : undefined}
      data-slot="leaf-row"
      data-row-id={id}
      data-depth={nested ? 1 : undefined}
      data-parent-row-id={parentId}
      data-selected={selected ? "" : undefined}
      {...(cellProps ? { [GRID_GROUP_ATTR]: groupId } : {})}
      className={cn("group/row", isNew && "row-new", cellProps && GRID_ROW_CLASS, nested && "text-foreground-soft")}
      onKeyDown={ctx.hasRowDelete ? (event) => rowDeleteKeyDown(event, () => ctx.deleteRow(row)) : undefined}
    >
      {ctx.selectable ? (
        <td data-slot="row-select-cell" className={cn("border-b border-border py-0 group-hover/row:bg-muted/50 group-data-[selected]/row:bg-muted", SELECT_CELL_CLASS)}>
          {props.isRowSelectable?.(row) === false ? null : (
            <SelectCheckbox
              checked={selected}
              label={SELECT_ROW_LABEL(props.getRowLabel?.(row) ?? id)}
              onToggle={(range) => ctx.toggleSelect(id, range)}
            />
          )}
        </td>
      ) : null}
      {ctx.openColumn ? (
        <td
          data-slot="row-open-cell"
          {...(cellProps && rowLink ? cellProps(id, OPEN_COLUMN_KEY, "inert") : {})}
          className={cn(
            "w-10 border-b border-border px-1 py-0 text-center group-hover/row:bg-muted/50 group-data-[selected]/row:bg-muted",
            cellProps && rowLink && GRID_CELL_CLASS,
            nested && "bg-muted/30",
          )}
        >
          {rowLink ? (
            <Link
              href={rowLink}
              prefetch={false}
              tabIndex={-1}
              data-slot="row-open"
              aria-label={OPEN_TASK_LABEL}
              title={OPEN_TASK_LABEL}
              className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "text-muted-foreground")}
            >
              <ArrowUpRight aria-hidden="true" className="size-4" />
            </Link>
          ) : null}
        </td>
      ) : null}
      {columns.map((column, columnIndex) => {
        const first = columnIndex === 0;
        const custom = props.renderCell?.(column.key, row);
        let content: ReactNode = custom !== undefined ? custom : formatCell(column, row);
        const href = first ? rowLink : null;
        if (first) {
          content = (
            <span className="inline-flex max-w-full items-center gap-1.5">
              {href ? (
                <Link
                  href={href}
                  prefetch={false}
                  tabIndex={cellProps ? -1 : undefined}
                  className={cn(
                    "truncate underline decoration-border underline-offset-[3px]",
                    muted ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  {content}
                </Link>
              ) : (
                <span className={cn("truncate", muted && "text-muted-foreground")}>{content}</span>
              )}
              {nestedText ? <span className="sr-only">{`, ${nestedText}`}</span> : null}
              {isNew ? (
                <Badge variant="secondary" className="text-[11px]">
                  {NEW_ROW_LABEL}
                </Badge>
              ) : null}
            </span>
          );
          if (hasToggle) {
            content = (
              <span className="inline-flex max-w-full items-center gap-1">
                <button
                  type="button"
                  aria-expanded={detailOpen}
                  aria-controls={controls}
                  aria-label={toggleLabel}
                  data-slot="row-detail-toggle"
                  onClick={() => ctx.toggleDetail(row)}
                  className="-ml-7 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {detailOpen ? <ChevronDown aria-hidden="true" className="size-3.5" /> : <ChevronRight aria-hidden="true" className="size-3.5" />}
                </button>
                {content}
              </span>
            );
          }
        }
        const heat = heatLevel(props.heat, column.key, row[column.key]);
        const edit = column.edit;
        if (cellProps && edit) {
          content = (
            <EditableCell row={row} rowId={id} columnKey={column.key} edit={edit} canEdit={column.canEdit} label={column.label}>
              {content}
            </EditableCell>
          );
        }
        return (
          <td
            key={column.key}
            data-column={column.key}
            data-heat={heat ?? undefined}
            {...(cellProps ? cellProps(id, column.key, cellEditState(row, edit, column.canEdit).state) : {})}
            onKeyDown={
              cellProps && first && hasToggle && nestedMode
                ? (event) => nestedToggleKeyDown(event, () => ctx.toggleDetail(row), detailOpen)
                : cellProps && first && nested
                  ? (event) => nestedParentKeyDown(event, parentId, column.key)
                  : undefined
            }
            className={cn(cellClass(column, first, heat), cellProps && GRID_CELL_CLASS, nested && "bg-muted/30", nested && first && "pl-16")}
          >
            {content}
          </td>
        );
      })}
      {ctx.trail > 0 ? (
        <td data-slot="row-actions-cell" className="border-b border-border px-1 py-0 text-right group-hover/row:bg-muted/50">
          <RowActionsMenu rowLabel={props.getRowLabel?.(row) ?? id} actions={props.rowActions?.(row) ?? []} />
        </td>
      ) : null}
    </tr>
  );
}

/** Memoized (#1312): a row re-renders only when its row, its flags or `ctx` change. */
const LeafRow = memo(LeafRowView) as typeof LeafRowView;

/** The rows of a group that holds rows: leaf rows, skeleton, "Cargar más" and quick-add last. */
function GroupRows<Row extends Record<string, unknown>>({
  ctx,
  group,
  selectedIds,
  rowDetail,
}: {
  ctx: Ctx<Row>;
  group: Group<Row>;
  selectedIds: ReadonlySet<string>;
  rowDetail?: RowDetail<Row>;
}) {
  const span = ctx.columns.length + ctx.lead + ctx.trail;
  return (
    <>
      {(group.rows ?? []).map((row, index) => {
        const id = ctx.idOf(row, index);
        const detail = rowDetail && hasRowDetail(rowDetail, row) ? rowDetail : undefined;
        const detailOpen = detail?.isOpen(row) ?? false;
        const detailId = domId("fila-detalle", id);
        // Nested rows (#1048): the open row's children render as rows of this table.
        const nestedMode = detail?.rows !== undefined;
        const childRows = nestedMode && detailOpen ? detail?.rows?.(row) : undefined;
        const childIds = (childRows ?? []).map((child, i) => ctx.idOf(child, i));
        const controls = !detailOpen ? undefined : nestedMode && childRows ? childIds.map((c) => domId("subfila", c)).join(" ") || undefined : detailId;
        return (
          <Fragment key={id}>
            <LeafRow
              ctx={ctx}
              row={row}
              index={index}
              groupId={group.id}
              selected={selectedIds.has(id)}
              toggleLabel={detail?.label(row)}
              detailOpen={detailOpen}
              nestedMode={nestedMode}
              controls={controls}
            />
            {detail && detailOpen && nestedMode ? (
              <>
                {(childRows ?? []).map((child, i) => (
                  <LeafRow
                    key={childIds[i]}
                    ctx={ctx}
                    row={child}
                    index={i}
                    groupId={group.id}
                    selected={selectedIds.has(childIds[i])}
                    parentId={id}
                    nestedText={rowDetail?.nestedLabel?.(child, row)}
                  />
                ))}
                {childRows === undefined ? (
                  <tr id={detailId} data-slot="nested-loading">
                    <td colSpan={span} className="border-b border-border px-3 py-2 pl-16">
                      <LoadingSkeleton variant="table" rows={1} />
                    </td>
                  </tr>
                ) : null}
                {detail.after?.(row) ?? null}
              </>
            ) : null}
            {detail && detailOpen && !nestedMode ? (
              <tr id={detailId} data-slot="row-detail">
                {/* `data-row-detail`: the outer keyboard grid skips the cells of a table rendered here. */}
                <td colSpan={span} data-row-detail="" className="border-b border-border bg-muted/30 p-0">
                  {detail.render?.(row)}
                </td>
              </tr>
            ) : null}
          </Fragment>
        );
      })}
      {isPending(group) ? (
        <tr data-slot="group-loading">
          <td colSpan={span} className="border-b border-border px-3 py-2">
            <LoadingSkeleton variant="table" rows={SKELETON_ROWS} />
          </td>
        </tr>
      ) : null}
      {group.hasMore && !group.loading ? (
        <tr data-slot="load-more">
          <td colSpan={span} className="border-b border-border px-3 py-1 pl-10">
            <Button type="button" variant="link" size="sm" onClick={() => ctx.loadMore(group.id)}>
              {loadMoreText(group.remaining)}
            </Button>
          </td>
        </tr>
      ) : null}
      {group.quickAdd ?? null}
    </>
  );
}

function ChildGroupView<Row extends Record<string, unknown>>({
  ctx,
  group,
  open,
  selectedIds,
  rowDetail,
  anchorId,
  setHeaderRef,
}: {
  ctx: Ctx<Row>;
  group: Group<Row>;
  open: boolean;
  selectedIds: ReadonlySet<string>;
  rowDetail?: RowDetail<Row>;
  /** "table" layout: the group row is the "Ir a" target. */
  anchorId?: string;
  setHeaderRef?(id: string, el: HTMLButtonElement | null): void;
}) {
  const toggle = () => ctx.toggleGroup(group.id);
  const bodyId = domId("grupo-filas", group.id);
  if (group.headless) {
    return (
      <tbody data-slot="child-rows" data-group-id={group.id}>
        <GroupRows ctx={ctx} group={group} selectedIds={selectedIds} rowDetail={rowDetail} />
      </tbody>
    );
  }
  return (
    <>
      <tbody data-slot="child-group" data-group-id={group.id}>
        <tr id={anchorId} className={anchorId ? "scroll-mt-12" : undefined}>
          <td colSpan={ctx.columns.length + ctx.lead + ctx.trail} className="border-b border-border p-0">
            <button
              ref={setHeaderRef ? (el) => setHeaderRef(group.id, el) : undefined}
              type="button"
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={toggle}
              onKeyDown={(event) => headerKeyDown(event, toggle)}
              className="flex w-full flex-wrap items-center gap-2.5 bg-muted/50 px-3 py-2 text-left text-[12.5px] font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <ChevronDown aria-hidden="true" className="chev size-3.5 shrink-0 text-muted-foreground" />
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-muted-foreground"
                style={group.color ? { backgroundColor: group.color } : undefined}
              />
              <span>{group.label}</span>
              {group.caption ? <span className="font-mono font-normal text-muted-foreground">{group.caption}</span> : null}
              <span className="flex-1" />
              <ChildMetrics metrics={group.metrics} />
            </button>
          </td>
        </tr>
      </tbody>
      <tbody id={bodyId} hidden={!open} data-slot="child-rows" className={open ? "anim-in" : undefined}>
        {open ? <GroupRows ctx={ctx} group={group} selectedIds={selectedIds} rowDetail={rowDetail} /> : null}
      </tbody>
    </>
  );
}

/** Memoized (#1312): a second-level group re-renders only when its group, open state, selection or `ctx` change. */
const ChildGroup = memo(ChildGroupView) as typeof ChildGroupView;

/** `<tfoot>` of a top group: "auto" totals over its loaded leaf rows; explicit values win per column. */
function GroupFooterRow<Row extends Record<string, unknown>>({ ctx, group }: { ctx: Ctx<Row>; group: Group<Row> }) {
  if (!group.footer) return null;
  const rows = leafRows(group);
  const first = ctx.columns[0]?.key;
  const auto: Record<string, string | number> = computeTotals({ columns: ctx.columns, rows, totals: "auto" }, ctx.columns) ?? {};
  if (first) auto[first] = `Total · ${rows.length} ${rows.length === 1 ? "tarea" : "tareas"}`;
  const totals = group.footer === "auto" ? auto : { ...auto, ...group.footer };
  return (
    <tfoot>
      <FooterCells ctx={ctx} totals={totals} slot="group-footer" />
    </tfoot>
  );
}

function TopGroup<Row extends Record<string, unknown>>({
  ctx,
  view,
  group,
  isOpen,
  setHeaderRef,
}: {
  ctx: Ctx<Row>;
  view: View<Row>;
  group: Group<Row>;
  isOpen(id: string): boolean;
  setHeaderRef(id: string, el: HTMLButtonElement | null): void;
}) {
  const open = isOpen(group.id);
  const toggle = () => ctx.toggleGroup(group.id);
  const bodyId = domId("grupo-cuerpo", group.id);
  const children = group.children ?? [];
  const ownRows = group.rows !== undefined || !hasChildren(group) || group.loading === true;
  const selectedIds = view.selection.selected;
  const rowDetail = view.props.rowDetail;
  return (
    <section
      id={groupAnchorId(group.id)}
      aria-label={group.label}
      data-slot="group-card"
      className="scroll-mt-4 overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-card)]"
    >
      <button
        ref={(el) => setHeaderRef(group.id, el)}
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={toggle}
        onKeyDown={(event) => headerKeyDown(event, toggle)}
        className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <ChevronDown aria-hidden="true" className="chev size-4 shrink-0 text-muted-foreground" />
        {group.color ? (
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />
        ) : null}
        <span className="text-[15px] font-semibold text-foreground">{group.label}</span>
        {group.caption ? <span className="font-mono text-[12.5px] text-muted-foreground">{group.caption}</span> : null}
        <span className="flex-1" />
        <TopMetrics metrics={group.metrics} />
      </button>
      <div id={bodyId} hidden={!open} className={open ? "anim-in" : undefined}>
        {open ? (
          <div className="overflow-x-auto border-t">
            <table
              aria-label={`${view.props.label} · ${group.label}`}
              role={ctx.cellProps ? "grid" : undefined}
              className="table-fixed border-collapse text-[12.5px]"
              style={view.resize.tableStyle}
            >
              {view.resize.colgroup(colgroupOptions(ctx))}
              <thead className="sticky top-0">
                <HeaderRow ctx={ctx} view={view} rowIds={orderedRowIds([group], ctx.idOf, rowDetail, view.props.isRowSelectable)} />
              </thead>
              {ownRows ? (
                <tbody data-slot="group-rows">
                  <GroupRows ctx={ctx} group={group} selectedIds={selectedIds} rowDetail={rowDetail} />
                </tbody>
              ) : null}
              {children.map((child) => (
                <ChildGroup key={child.id} ctx={ctx} group={child} open={isOpen(child.id)} selectedIds={selectedIds} rowDetail={rowDetail} />
              ))}
              <GroupFooterRow ctx={ctx} group={group} />
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function GroupedTable<Row extends Record<string, unknown>>(p: GroupedTableProps<Row>): ReactNode {
  const groups = useMemo(() => visibleGroups(p.groups), [p.groups]);
  const columns = useMemo(() => visibleColumns(p.columns, "analitico"), [p.columns]);
  const ids = useMemo(() => allIds(groups), [groups]);
  const editable = columns.some((column) => column.edit !== undefined);
  const openColumn = editable && Boolean(p.rowHref);
  const { getRowId } = p;
  const idOf = useMemo(
    () => (row: Row, index: number) => getRowId?.(row, index) ?? rowId(row, index),
    [getRowId],
  );
  const rowOrder = useMemo(() => orderedRowIds(groups, idOf, p.rowDetail, p.isRowSelectable), [groups, idOf, p.rowDetail, p.isRowSelectable]);
  // Uncontrolled: the ids whose state differs from `defaultExpanded`.
  const [toggled, setToggled] = useState<ReadonlySet<string>>(() => new Set());
  const defaults = p.defaultExpanded ?? true;
  const defaultOpen = (id: string) => (Array.isArray(defaults) ? defaults.includes(id) : defaults);
  const controlled = p.expanded !== undefined;
  const expandedSet = useMemo(() => (p.expanded ? new Set(p.expanded) : null), [p.expanded]);
  const isOpen = (id: string) => (expandedSet ? expandedSet.has(id) : defaultOpen(id) !== toggled.has(id));

  // The grid re-syncs its tab stop only when the rows or the open groups change, not on every render (#1312).
  const lazyKey = ids.filter(isOpen).join("\u0000");
  const grid = useCellGrid(editable, [rowOrder, lazyKey, p.loading, p.error]);
  const selection = useTableSelection(p, rowOrder);
  const selectable = selection.enabled;
  const resize = useColumnResize({
    tableId: p.tableId,
    columns,
    extraWidth:
      (selectable ? SELECT_COLUMN_WIDTH : 0) + (openColumn ? OPEN_COLUMN_WIDTH : 0) + (p.rowActions ? ROW_ACTIONS_WIDTH : 0),
  });

  const requested = useRef(new Set<string>());
  const headers = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);

  function commit(next: string[]) {
    if (!controlled) {
      const nextSet = new Set(next);
      setToggled(new Set(ids.filter((id) => defaultOpen(id) !== nextSet.has(id))));
    }
    p.onExpandedChange?.(next);
  }

  function expand(id: string) {
    requested.current.add(id);
    p.onGroupExpand?.(id);
  }

  function toggle(id: string) {
    const opening = !isOpen(id);
    commit(opening ? ids.filter((other) => other === id || isOpen(other)) : ids.filter((other) => other !== id && isOpen(other)));
    if (opening) expand(id);
  }

  // The latest props and handlers, for the callbacks the rows share through `ctx` (events only).
  const latest = useRef({ p, selection, toggle });
  useEffect(() => {
    latest.current = { p, selection, toggle };
  });
  const toggleSelect = useCallback((id: string, range: boolean) => latest.current.selection.toggle(id, range), []);
  const toggleGroup = useCallback((id: string) => latest.current.toggle(id), []);
  const toggleDetail = useCallback((row: Row) => latest.current.p.rowDetail?.onToggle(row), []);
  const deleteRow = useCallback((row: Row) => latest.current.p.onRowDelete?.(row), []);
  const loadMore = useCallback((id: string) => latest.current.p.onLoadMore?.(id), []);

  const { renderCell, rowHref, isRowNew, isRowMuted, heat, isRowSelectable, getRowLabel, rowActions } = p;
  const hasRowDelete = Boolean(p.onRowDelete);
  const cellProps = editable ? grid.cellProps : null;
  const lead = (selectable ? 1 : 0) + (openColumn ? 1 : 0);
  const trail = rowActions ? 1 : 0;
  const ctx = useMemo<Ctx<Row>>(
    () => ({
      props: { renderCell, rowHref, isRowNew, isRowMuted, getRowId, heat, isRowSelectable, getRowLabel, rowActions } as RowProps<Row>,
      columns,
      cellProps,
      selectable,
      openColumn,
      hasRowDelete,
      lead,
      trail,
      idOf,
      toggleSelect,
      toggleGroup,
      toggleDetail,
      deleteRow,
      loadMore,
    }),
    [
      renderCell,
      rowHref,
      isRowNew,
      isRowMuted,
      getRowId,
      heat,
      isRowSelectable,
      getRowLabel,
      rowActions,
      columns,
      cellProps,
      selectable,
      openColumn,
      hasRowDelete,
      lead,
      trail,
      idOf,
      toggleSelect,
      toggleGroup,
      toggleDetail,
      deleteRow,
      loadMore,
    ],
  );

  const allOpen = ids.length > 0 && ids.every(isOpen);
  function toggleAll() {
    if (allOpen) {
      commit([]);
      return;
    }
    const closed = ids.filter((id) => !isOpen(id));
    commit(ids);
    closed.forEach(expand);
  }

  // Lazy rows: ask once for every group that is open without rows (e.g. open from the start).
  useEffect(() => {
    if (!p.onGroupExpand || lazyKey === "") return;
    for (const id of lazyKey.split("\u0000")) {
      if (requested.current.has(id)) continue;
      const group = findGroup(groups, id);
      if (!group || group.loading || group.rows !== undefined || hasChildren(group)) continue;
      requested.current.add(id);
      p.onGroupExpand(id);
    }
  }, [lazyKey, groups, p]);

  // "Ir a": once the group is open, scroll its card into view and focus its header.
  useEffect(() => {
    const id = pendingFocus.current;
    if (id === null) return;
    pendingFocus.current = null;
    document
      .getElementById(groupAnchorId(id))
      ?.scrollIntoView?.({ block: "start", behavior: prefersReducedMotion() ? "instant" : "smooth" });
    headers.current.get(id)?.focus({ preventScroll: true });
  }, [focusTick]);

  function goTo(event: MouseEvent<HTMLElement>, id: string) {
    event.preventDefault();
    if (!isOpen(id)) toggle(id);
    pendingFocus.current = id;
    setFocusTick((n) => n + 1);
  }

  const setHeaderRef = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) headers.current.set(id, el);
    else headers.current.delete(id);
  }, []);

  if (p.loading) return <LoadingSkeleton variant="table" />;
  if (p.error) return <ErrorState title={p.error.title} onRetry={p.error.onRetry} />;
  if (groups.length === 0) return <EmptyState {...(p.emptyState ?? { title: GROUPED_TABLE_EMPTY_TITLE })} />;

  const topIds = new Set(groups.map((group) => group.id));
  const anchors = (p.anchors ?? []).filter((anchor) => topIds.has(anchor.groupId));
  const view: View<Row> = { props: p, selection, resize };

  // One wrapper for two owners: the keyboard grid and the column widths.
  const setRoot = mergeRootRefs(resize.attachRoot, editable ? grid.rootRef : null);
  const body = (
    <div data-slot="grouped-table" style={resize.rootStyle} className="flex min-w-0 flex-col gap-3" {...(editable ? grid.rootProps : {})}
      {...(selection.enabled
        ? {
            onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
              grid.rootProps.onKeyDown(event);
              selection.onKeyDown(event);
            },
          }
        : {})}
      ref={setRoot}
    >
      {anchors.length > 0 || p.toggleAll !== false || p.toolbar || resize.canReset ? (
      <div className="flex flex-wrap items-center gap-2">
        {anchors.length > 0 ? (
          <nav aria-label={ANCHORS_LABEL} className="flex flex-wrap items-center gap-2">
            <span aria-hidden="true" className="font-mono text-[11px] tracking-[.08em] text-muted-foreground uppercase">
              {ANCHORS_LABEL}
            </span>
            {anchors.map((anchor) => (
              <a
                key={anchor.groupId}
                href={`#${groupAnchorId(anchor.groupId)}`}
                onClick={(event: MouseEvent<HTMLElement>) => goTo(event, anchor.groupId)}
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-[30px] gap-2 rounded-[10px] px-3 text-[12.5px] font-medium",
                )}
              >
                {anchor.label}
                <span
                  className={cn(
                    "font-mono",
                    anchor.tone === "destructive" && anchor.count > 0 ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {anchor.count}
                </span>
              </a>
            ))}
            {p.anchorsCaption ? <span className="text-xs text-muted-foreground">{p.anchorsCaption}</span> : null}
          </nav>
        ) : null}
        <span className="flex-1" />
        {p.toolbar ?? null}
        {resize.resetButton()}
        {p.toggleAll !== false ? (
          <Button type="button" variant="link" size="sm" onClick={toggleAll}>
            {allOpen ? COLLAPSE_ALL_LABEL : EXPAND_ALL_LABEL}
          </Button>
        ) : null}
      </div>
      ) : null}
      {p.layout === "table" ? (
        <section aria-label={p.label} data-slot="group-card" className="overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-card)]">
          <div className="overflow-x-auto">
            <table
              role={editable ? "grid" : undefined}
              className="table-fixed border-collapse text-[12.5px]"
              style={resize.tableStyle}
            >
              <caption className="sr-only">{p.label}</caption>
              {resize.colgroup(colgroupOptions({ selectable, openColumn, trail }))}
              <thead className="sticky top-0 z-10">
                <HeaderRow ctx={ctx} view={view} rowIds={rowOrder} />
              </thead>
              {groups.map((group) => (
                <ChildGroup
                  key={group.id}
                  ctx={ctx}
                  group={group}
                  open={isOpen(group.id)}
                  selectedIds={selection.selected}
                  rowDetail={p.rowDetail}
                  anchorId={groupAnchorId(group.id)}
                  setHeaderRef={setHeaderRef}
                />
              ))}
              {p.footerRow ? (
                <tfoot>
                  <FooterCells ctx={ctx} totals={p.footerRow} slot="table-footer" />
                </tfoot>
              ) : null}
            </table>
          </div>
        </section>
      ) : (
        groups.map((group) => <TopGroup key={group.id} ctx={ctx} view={view} group={group} isOpen={isOpen} setHeaderRef={setHeaderRef} />)
      )}
      {p.totals ? (
        <div
          data-slot="grouped-table-totals"
          className="flex flex-wrap justify-between gap-2 rounded-lg border bg-muted px-4 py-3 text-[12.5px] font-semibold text-foreground"
        >
          <span>{p.totals.label}</span>
          <span className="font-mono">{p.totals.summary}</span>
        </div>
      ) : null}
    </div>
  );
  return editable ? <CellGridContext.Provider value={grid.api}>{body}</CellGridContext.Provider> : body;
}
