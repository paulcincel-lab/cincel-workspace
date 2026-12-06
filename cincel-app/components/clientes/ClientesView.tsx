"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { FileText, Hourglass, UserCheck, Users } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { ClientesHeader } from "@/components/clientes/ClientesHeader";
import { ClientesTable } from "@/components/clientes/ClientesTable";
import { FiltersBar, type FiltersBarField } from "@/components/patterns/FiltersBar";
import { EmptyState } from "@/components/shell/EmptyState";
import { Button } from "@/components/ui/shadcn/button";
import { Skeleton } from "@/components/ui/shadcn/skeleton";
import { KpiRow, type KpiTileProps } from "@/components/v2/layout/KpiRow";
import { resolveClientsCapabilities } from "@/lib/auth/permissions";
import {
  DEFAULT_CLIENTES_FILTERS,
  clientesFiltersSearch,
  hasClientesFilters,
} from "@/lib/clientes-v2/list-view";
import { clientesListOptions } from "@/lib/query/options/clientes-v2";
import { selectAuthenticatedUser, useSessionStore } from "@/lib/stores/session-store";
import { useClientesUi } from "@/lib/stores/clientes-ui";
import {
  CLIENTE_ESTADOS,
  CLIENTE_ESTADO_LABEL,
  CLIENTE_KIND_LABEL,
  type ClienteRow,
  type ClientesFilters,
  type ClientesPageData,
} from "@/lib/types/clientes-v2";
import { cn } from "@/lib/utils";

/**
 * Clientes activos (slide 14, "Solo vista en tabla"): the header with
 * "Nuevo registro", the section tabs, the four KPI tiles, the filter bar
 * (search, Estado, Tipo, Giro) and the table. One experience: no grid or list
 * toggle. Reads `qk.clientes.list(filters)` (prefetched by the page); the
 * filters live in the URL, so a change replaces the URL and the page passes
 * the new `filters`. "Cargar más" fetches the next cursor page in the click
 * handler and appends its rows.
 */
export type ClientesViewProps = {
  filters: ClientesFilters;
  className?: string;
};

export const CLIENTES_SEARCH_LABEL = "Buscar cliente";
export const CLIENTES_EMPTY_TITLE = "Aún no hay clientes";
export const CLIENTES_EMPTY_DESCRIPTION = "Registra el primero para dar seguimiento a la relación y a sus proyectos.";
export const CLIENTES_NO_MATCH = "Ningún cliente coincide con los filtros.";
export const CLIENTES_CLEAR_FILTERS = "Quitar filtros";
export const CLIENTES_KPI_LABEL = {
  total: "Clientes totales",
  activos: "Clientes activos",
  potenciales: "Potenciales (solicitudes y cotizaciones)",
  enPropuesta: "En propuesta",
} as const;

const SEARCH_DEBOUNCE_MS = 300;

export function ClientesView({ filters, className }: ClientesViewProps): ReactNode {
  const { data } = useSuspenseQuery(clientesListOptions(filters));
  return (
    <div data-slot="clientes-view" className={cn("flex min-w-0 flex-col gap-4", className)}>
      <ClientesHeader section="activos" counts={data.counts} giros={data.giros} />
      <ClientesKpis kpis={data.kpis} />
      <ClientesContent key={JSON.stringify({ ...filters, cursor: null })} data={data} filters={filters} />
    </div>
  );
}

function ClientesKpis({ kpis }: { kpis: ClientesPageData["kpis"] }): ReactNode {
  const tiles: KpiTileProps[] = [
    { id: "total", size: "lg", label: CLIENTES_KPI_LABEL.total, value: kpis.total, icon: Users },
    { id: "activos", size: "lg", label: CLIENTES_KPI_LABEL.activos, value: kpis.activos, icon: UserCheck },
    { id: "potenciales", size: "lg", label: CLIENTES_KPI_LABEL.potenciales, value: kpis.potenciales, icon: Hourglass },
    { id: "propuesta", size: "lg", label: CLIENTES_KPI_LABEL.enPropuesta, value: kpis.enPropuesta, icon: FileText },
  ];
  return <KpiRow tiles={tiles} spacing="widget" />;
}

/** The filter bar and the table; remounts (and drops the extra pages) when the filters change. */
function ClientesContent({ data, filters }: { data: ClientesPageData; filters: ClientesFilters }): ReactNode {
  const router = useRouter();
  const pathname = usePathname() ?? "/clientes";
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const user = useSessionStore(selectAuthenticatedUser);
  const canCreate = resolveClientsCapabilities(user).canCreateClient;

  const [q, setQ] = useState(filters.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  // Extra pages belong to the first page they followed: a refetch of it drops them.
  const [extra, setExtra] = useState<{ base: ClientesPageData; rows: ClienteRow[]; nextCursor: string | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const current = extra && extra.base === data ? extra : null;
  const rows = current ? [...data.rows, ...current.rows] : data.rows;
  const nextCursor = current ? current.nextCursor : data.nextCursor;

  function writeUrl(next: ClientesFilters) {
    const search = clientesFiltersSearch(next, new URLSearchParams(searchParams?.toString() ?? ""));
    router.replace(`${pathname}${search ? `?${search}` : ""}`, { scroll: false });
  }

  function update(patch: Partial<ClientesFilters>) {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    writeUrl({ ...filters, ...patch, q });
  }

  function handleSearch(value: string) {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      writeUrl({ ...filters, q: value });
    }, SEARCH_DEBOUNCE_MS);
  }

  async function loadMore(cursor: string) {
    setLoadingMore(true);
    try {
      const page = await qc.fetchQuery(clientesListOptions({ ...filters, cursor }));
      setExtra({ base: data, rows: [...(current?.rows ?? []), ...page.rows], nextCursor: page.nextCursor });
    } catch {
      // The button stays so the click can be repeated.
    } finally {
      setLoadingMore(false);
    }
  }

  const fields: FiltersBarField[] = [
    {
      key: "estado",
      label: "Estado",
      allLabel: "Todos",
      value: filters.estado,
      options: CLIENTE_ESTADOS.map((value) => ({ value, label: CLIENTE_ESTADO_LABEL[value] })),
      onChange: (value) => update({ estado: value as ClientesFilters["estado"] }),
    },
    {
      key: "tipo",
      label: "Tipo",
      allLabel: "Todos",
      value: filters.tipo,
      options: (Object.keys(CLIENTE_KIND_LABEL) as (keyof typeof CLIENTE_KIND_LABEL)[]).map((value) => ({
        value,
        label: CLIENTE_KIND_LABEL[value],
      })),
      onChange: (value) => update({ tipo: value as ClientesFilters["tipo"] }),
    },
    {
      key: "giro",
      label: "Giro",
      allLabel: "Todos",
      value: filters.giro,
      options: data.giros.map((value) => ({ value, label: value })),
      onChange: (value) => update({ giro: value }),
    },
  ];

  const filtered = hasClientesFilters(filters);
  const bar = <FiltersBar search={{ value: q, placeholder: CLIENTES_SEARCH_LABEL, onChange: handleSearch }} fields={fields} />;

  if (rows.length === 0 && !filtered) {
    return (
      <EmptyState
        icon={Users}
        title={CLIENTES_EMPTY_TITLE}
        description={canCreate ? CLIENTES_EMPTY_DESCRIPTION : undefined}
        action={canCreate ? { label: "Nuevo cliente", onClick: () => useClientesUi.getState().openClienteForm("nuevo") } : undefined}
      />
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {bar}
      {rows.length > 0 ? (
        <ClientesTable rows={rows} nextCursor={nextCursor} onLoadMore={loadMore} loadingMore={loadingMore} />
      ) : (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-card px-4 py-8 text-center text-[12.5px]">
          <p>{CLIENTES_NO_MATCH}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setQ("");
              writeUrl({ ...DEFAULT_CLIENTES_FILTERS });
            }}
          >
            {CLIENTES_CLEAR_FILTERS}
          </Button>
        </div>
      )}
    </div>
  );
}

/** What the route shows while the first read loads: the tiles and the table rows as placeholders. */
export function ClientesViewSkeleton(): ReactNode {
  return (
    <div data-slot="clientes-view-skeleton" role="status" aria-label="Cargando clientes" className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-9 w-full sm:w-64" />
      <div className="flex flex-col gap-2">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    </div>
  );
}
