"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ArchiveClienteDialog } from "@/components/clientes/ArchiveClienteDialog";
import { ProjectTable, type ProjectTableColumn } from "@/components/proyectos/ProjectTable";
import { formatDeliveryDate } from "@/components/proyectos/projects-portfolio-data";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import { loadMoreText, type TableRowAction } from "@/components/widgets/table-rows";
import { clienteEstadoVariant, projectCountText } from "@/lib/clientes-v2/list-view";
import { resolveClientsCapabilities } from "@/lib/auth/permissions";
import { selectAuthenticatedUser, useSessionStore } from "@/lib/stores/session-store";
import { useClientesUi } from "@/lib/stores/clientes-ui";
import { CLIENTE_ESTADO_LABEL, type ClienteRow } from "@/lib/types/clientes-v2";
import { cn } from "@/lib/utils";

/**
 * The clients table of Clientes activos (slide 14): Cliente (photo, name and
 * razón social), Giro, Proyectos, Último proyecto, Estado, Relación desde and
 * the ⋯ menu (Ver ficha, Editar, Archivar). A click on the row opens
 * `/clientes/<id>`; the name is the link for the keyboard. "Cargar más"
 * under the last row asks for the next page (`onLoadMore(cursor)`).
 */
export type ClientesTableProps = {
  rows: ClienteRow[];
  nextCursor: string | null;
  onLoadMore?: (cursor: string) => void;
  /** The next page is on its way. */
  loadingMore?: boolean;
  className?: string;
};

export const CLIENTES_TABLE_LABEL = "Clientes";

const DASH = <span className="text-muted-foreground">—</span>;

export function ClientesTable({ rows, nextCursor, onLoadMore, loadingMore = false, className }: ClientesTableProps): ReactNode {
  const router = useRouter();
  const user = useSessionStore(selectAuthenticatedUser);
  const caps = resolveClientsCapabilities(user);
  const [archiving, setArchiving] = useState<{ id: string; name: string } | null>(null);

  const columns: ProjectTableColumn<ClienteRow>[] = [
    {
      key: "cliente",
      header: "Cliente",
      className: "min-w-56",
      cell: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <ProjectThumb name={row.name} src={row.coverUrl} />
          <div className="flex min-w-0 flex-col">
            <Link href={`/clientes/${row.id}`} title={row.name} className="truncate font-medium underline-offset-3 hover:underline">
              {row.name}
            </Link>
            {row.legalName ? (
              <span className="truncate text-xs text-muted-foreground" title={row.legalName}>
                {row.legalName}
              </span>
            ) : null}
          </div>
        </div>
      ),
    },
    { key: "giro", header: "Giro", cell: (row) => (row.industry ? <span>{row.industry}</span> : DASH) },
    {
      key: "proyectos",
      header: "Proyectos",
      cell: (row) => <span className="tabular-nums">{projectCountText(row.projectCount)}</span>,
    },
    {
      key: "ultimo",
      header: "Último proyecto",
      className: "min-w-40",
      cell: (row) =>
        row.lastProject ? (
          <Link
            href={`/proyectos/${row.lastProject.id}`}
            title={row.lastProject.name}
            className="block max-w-56 truncate underline-offset-3 hover:underline"
          >
            {row.lastProject.name}
          </Link>
        ) : (
          DASH
        ),
    },
    {
      key: "estado",
      header: "Estado",
      cell: (row) => <Badge variant={clienteEstadoVariant(row.estado)}>{CLIENTE_ESTADO_LABEL[row.estado]}</Badge>,
    },
    {
      key: "desde",
      header: "Relación desde",
      cell: (row) => <span className="font-mono text-xs">{formatDeliveryDate(row.relationSince)}</span>,
    },
  ];

  function actionsOf(row: ClienteRow): TableRowAction[] {
    const actions: TableRowAction[] = [
      { id: "ver", label: "Ver ficha", onSelect: () => router.push(`/clientes/${row.id}`) },
    ];
    if (caps.canEditClient) {
      actions.push({
        id: "editar",
        label: "Editar",
        onSelect: () => useClientesUi.getState().openClienteForm(row.id),
      });
      actions.push({
        id: "archivar",
        label: "Archivar",
        onSelect: () => setArchiving({ id: row.id, name: row.name }),
      });
    }
    return actions;
  }

  return (
    <div data-slot="clientes-table" className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div className="min-w-0 overflow-x-auto">
        <ProjectTable<ClienteRow>
          label={CLIENTES_TABLE_LABEL}
          columns={columns}
          rows={rows}
          getRowId={(row) => row.id}
          getRowLabel={(row) => row.name}
          rowActions={actionsOf}
          onRowClick={(row) => router.push(`/clientes/${row.id}`)}
        />
      </div>
      {nextCursor && onLoadMore ? (
        <div className="flex justify-center">
          <Button type="button" variant="outline" size="sm" disabled={loadingMore} onClick={() => onLoadMore(nextCursor)}>
            {loadMoreText(undefined)}
          </Button>
        </div>
      ) : null}
      <ArchiveClienteDialog client={archiving} onOpenChange={(open) => (open ? null : setArchiving(null))} />
    </div>
  );
}
