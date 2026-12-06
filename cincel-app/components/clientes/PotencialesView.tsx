"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Clock, FileText, RefreshCw, UserPlus, Users } from "lucide-react";

import { RegistroRapidoSheet } from "@/components/clientes/RegistroRapidoSheet";
import { usePotencialMutations } from "@/components/clientes/use-potencial-mutations";
import { FiltersBar, type FiltersBarField } from "@/components/patterns/FiltersBar";
import { FormDialog } from "@/components/patterns/FormDialog";
import { EmptyState } from "@/components/shell/EmptyState";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { KpiRow } from "@/components/v2/layout/KpiRow";
import { ProspectStageBadge } from "@/components/widgets/prospectos-parts";
import { ROW_ACTIONS_HEADER, RowActionsMenu } from "@/components/widgets/RowActionsMenu";
import { draftOfRow, POTENCIALES_COPY, potencialesFiltersSearch } from "@/lib/clientes-v2/potenciales";
import { formatShortDate } from "@/lib/proyectos-v2/prospectos";
import { clientesPotencialesOptions } from "@/lib/query/options/clientes-v2";
import { useClientesUi } from "@/lib/stores/clientes-ui";
import type { PotencialRow, PotencialesFilters } from "@/lib/types/clientes-v2";
import {
  PROJECT_KINDS,
  PROJECT_KIND_LABEL,
  PROSPECT_STAGES,
  PROSPECT_STAGE_LABEL,
  type ProjectKind,
  type ProspectStage,
} from "@/lib/types/proyectos-v2";
import { cn } from "@/lib/utils";

/**
 * Clientes › Potenciales (#1271, slide 16): the prospects of Proyectos seen
 * from Clientes (D2). Four KPI tiles, the filter bar (search, Tipo de
 * proyecto, Estado) and a table only: a potencial has no page of its own, so
 * the name is not a link. The ⋯ menu edits (in the Registro rápido sheet),
 * converts to a client, archives or deletes with an undo toast. The sheet that
 * adds one opens from `useClientesUi().openQuickAdd()` (the page header's
 * "Nuevo registro"). Filters follow the URL; typing and choosing update them
 * at once and write the URL.
 */
export type PotencialesViewProps = {
  filters: PotencialesFilters;
  className?: string;
};

const SEARCH_DEBOUNCE_MS = 300;

export function PotencialesView({ filters, className }: PotencialesViewProps): ReactNode {
  const router = useRouter();
  const pathname = usePathname() ?? "/clientes";
  // The filters live in the URL: a change replaces it in a transition (the table keeps its rows while the next ones load) and the page passes the new `filters`.
  const [q, setQ] = useState(filters.q);
  const [pending, startTransition] = useTransition();
  const { data } = useSuspenseQuery(clientesPotencialesOptions(filters));
  const mutations = usePotencialMutations();
  const [editing, setEditing] = useState<PotencialRow | null>(null);
  const [converting, setConverting] = useState<PotencialRow | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );

  const filtered = filters.q !== "" || filters.tipoProyecto !== null || filters.estado !== null;
  const { kpis, rows } = data;
  const copy = POTENCIALES_COPY;

  function writeUrl(next: PotencialesFilters) {
    const search = potencialesFiltersSearch(next, new URLSearchParams(window.location.search));
    startTransition(() => router.replace(`${pathname}${search ? `?${search}` : ""}`, { scroll: false }));
  }

  function update(next: PotencialesFilters) {
    if (searchTimer.current) {
      clearTimeout(searchTimer.current);
      searchTimer.current = null;
    }
    writeUrl({ ...next, q: next.q.trim() });
  }

  function handleSearch(value: string) {
    setQ(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      searchTimer.current = null;
      writeUrl({ ...filters, q: value.trim() });
    }, SEARCH_DEBOUNCE_MS);
  }

  const tiles = useMemo(
    () => [
      { id: "total", label: copy.kpis.total, value: kpis.total, icon: Users, size: "lg" as const },
      { id: "cotizacion", label: copy.kpis.cotizacion, value: kpis.enCotizacion, icon: FileText, size: "lg" as const },
      { id: "seguimiento", label: copy.kpis.seguimiento, value: kpis.seguimiento, icon: RefreshCw, size: "lg" as const },
      {
        id: "sin-actividad",
        label: copy.kpis.sinActividad,
        value: kpis.sinActividad,
        icon: Clock,
        size: "lg" as const,
        caption: copy.sinActividadHint,
      },
    ],
    [copy, kpis],
  );

  const fields: FiltersBarField[] = [
    {
      key: "tipo",
      label: copy.tipoLabel,
      allLabel: "Todos",
      value: filters.tipoProyecto,
      options: PROJECT_KINDS.map((k) => ({ value: k, label: PROJECT_KIND_LABEL[k] })),
      onChange: (value) => update({ ...filters, q, tipoProyecto: (value as ProjectKind | null) ?? null }),
    },
    {
      key: "estado",
      label: copy.estadoLabel,
      allLabel: "Todos",
      value: filters.estado,
      options: PROSPECT_STAGES.map((s) => ({ value: s, label: PROSPECT_STAGE_LABEL[s] })),
      onChange: (value) => update({ ...filters, q, estado: (value as ProspectStage | null) ?? null }),
    },
  ];

  return (
    <div data-slot="potenciales" className={cn("flex min-w-0 flex-col gap-4", className)}>
      <KpiRow tiles={tiles} spacing="widget" />
      <FiltersBar
        fields={fields}
        search={{ value: q, placeholder: copy.searchPlaceholder, onChange: handleSearch }}
      />
      <div
        data-slot="potenciales-table"
        aria-busy={pending || undefined}
        className={cn("overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-card)]", pending && "opacity-70")}
      >
        {rows.length > 0 ? (
          <Table className="text-[12.5px]">
            <caption className="sr-only">{copy.table}</caption>
            <TableHeader>
              <TableRow className="bg-muted hover:bg-muted">
                <TableHead className="min-w-56">{copy.columns.name}</TableHead>
                <TableHead>{copy.columns.kind}</TableHead>
                <TableHead className="min-w-44">{copy.columns.contact}</TableHead>
                <TableHead>{copy.columns.estado}</TableHead>
                <TableHead>{copy.columns.date}</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">{ROW_ACTIONS_HEADER}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => (
                <TableRow key={row.id} data-potencial-id={row.id} className="group/row">
                  <TableCell>
                    <span className="block max-w-72 truncate font-semibold text-foreground">{row.name}</span>
                  </TableCell>
                  <TableCell>
                    {row.projectKind ? (
                      PROJECT_KIND_LABEL[row.projectKind]
                    ) : (
                      <span className="text-muted-foreground">{copy.noKind}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.contactName || row.contactPhone || row.contactEmail ? (
                      <div className="flex min-w-0 flex-col">
                        {row.contactName ? <span className="truncate">{row.contactName}</span> : null}
                        {row.contactPhone || row.contactEmail ? (
                          <span className="max-w-56 truncate text-xs text-muted-foreground">
                            {[row.contactPhone, row.contactEmail].filter(Boolean).join(" · ")}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">{copy.noContact}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <ProspectStageBadge stage={row.estado} />
                  </TableCell>
                  <TableCell className="font-mono text-xs">{formatShortDate(row.createdAt)}</TableCell>
                  <TableCell>
                    <RowActionsMenu
                      rowLabel={row.name}
                      actions={[
                        { id: "edit", label: copy.edit, onSelect: () => setEditing(row) },
                        { id: "convert", label: copy.convert, onSelect: () => setConverting(row) },
                        { id: "archive", label: copy.archive, onSelect: () => mutations.archiveWithUndo(row, index) },
                        {
                          id: "delete",
                          label: copy.remove,
                          destructive: true,
                          onSelect: () => mutations.removeWithUndo(row, index),
                        },
                      ]}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState
            icon={UserPlus}
            title={filtered ? copy.noMatch : copy.empty}
            description={filtered ? undefined : copy.emptyHint}
            action={filtered ? undefined : { label: copy.emptyAction, onClick: () => useClientesUi.getState().openQuickAdd() }}
          />
        )}
      </div>

      <RegistroRapidoSheet />
      <RegistroRapidoSheet
        key={editing?.id ?? "none"}
        open={editing !== null}
        editingId={editing?.id ?? null}
        initial={editing ? draftOfRow(editing) : undefined}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
      <FormDialog
        title={converting ? `Convertir «${converting.name}» en cliente` : copy.convert}
        description="El potencial pasa a Proyectos › En proceso y su contacto queda como cliente. Si el cliente ya existe, se vincula en lugar de crear otro."
        open={converting !== null}
        onOpenChange={(open) => {
          if (!open) setConverting(null);
        }}
        onSubmit={async () => {
          if (!converting) return;
          await mutations.convert.mutateAsync({ row: converting });
          setConverting(null);
        }}
        submitLabel={copy.convert}
      >
        <p className="text-sm text-muted-foreground">
          {converting?.contactName
            ? `Cliente: ${converting.contactName}.`
            : "No tiene contacto: el cliente se crea con el nombre del proyecto."}
        </p>
      </FormDialog>
    </div>
  );
}
