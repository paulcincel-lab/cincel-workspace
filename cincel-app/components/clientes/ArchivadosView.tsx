"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { Archive } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/shell/EmptyState";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import { restoreClientAction } from "@/lib/actions/clientes-actions";
import { resolveClientsCapabilities } from "@/lib/auth/permissions";
import {
  ARCHIVADOS_ALL_GIROS,
  ARCHIVADOS_EMPTY,
  ARCHIVADOS_EMPTY_HINT,
  ARCHIVADOS_NOTE,
  ARCHIVADOS_NO_MATCH,
  archivadosSearch,
  withoutArchivado,
} from "@/lib/clientes-v2/archivados";
import { formatShortDate } from "@/lib/proyectos-v2/prospectos";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { clientesArchivadosOptions } from "@/lib/query/options/clientes-v2";
import { selectCurrentUser, useSessionStore } from "@/lib/stores/session-store";
import type { ArchivadoRow, ArchivadosFilters, ArchivadosPageData } from "@/lib/types/clientes-v2";
import { cn } from "@/lib/utils";

/** How long typing waits before the search reaches the URL and the query key. */
const SEARCH_DEBOUNCE_MS = 300;
const ALL = "__all__";
const ARCHIVADOS_PREFIX = ["clientes", "archivados"] as const;

type Snapshot = Array<[readonly unknown[], ArchivadosPageData | undefined]>;

function removeRow(qc: QueryClient, id: string): Snapshot {
  const pages = qc.getQueriesData<ArchivadosPageData>({ queryKey: ARCHIVADOS_PREFIX });
  for (const [key, data] of pages) if (data) qc.setQueryData<ArchivadosPageData>(key, withoutArchivado(data, id));
  return pages;
}

export type ArchivadosViewProps = {
  filters: ArchivadosFilters;
  className?: string;
};

/**
 * Archivados of `/clientes` (#1272, plan D4): the note, search and Giro filter,
 * and the table (Cliente, Giro, Proyectos, Último proyecto, Archivado el) with
 * "Restaurar" on each row. Filters live in the URL (`?q=&giro=`); the rows are
 * `qk.clientes.archivados(f)`. Restoring takes the row out at once and brings
 * the client back to Clientes exactly as it was.
 */
export function ArchivadosView({ filters, className }: ArchivadosViewProps): ReactNode {
  const searchId = useId();
  const router = useRouter();
  const pathname = usePathname() ?? "/clientes";
  const searchParams = useSearchParams();
  const user = useSessionStore(selectCurrentUser);
  const canRestore = useMemo(() => (user ? resolveClientsCapabilities(user).canEditClient : false), [user]);

  const { data } = useSuspenseQuery(clientesArchivadosOptions(filters));

  const [text, setText] = useState(filters.q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function writeUrl(next: ArchivadosFilters) {
    const search = archivadosSearch(next, new URLSearchParams(searchParams?.toString() ?? ""));
    router.replace(`${pathname}${search ? `?${search}` : ""}`, { scroll: false });
  }

  function handleQuery(value: string) {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => writeUrl({ ...filters, q: value }), SEARCH_DEBOUNCE_MS);
  }

  function handleGiro(value: string | null) {
    if (timer.current) clearTimeout(timer.current);
    writeUrl({ q: text, giro: value && value !== ALL ? value : null });
  }

  const restore = useActionMutation<{ id: string }, { id: string }, Snapshot>((vars) => restoreClientAction(vars), {
    optimistic: {
      onMutate: async (qc, { id }) => {
        await qc.cancelQueries({ queryKey: ARCHIVADOS_PREFIX });
        return removeRow(qc, id);
      },
      rollback: (qc, snap) => {
        for (const [key, page] of snap) qc.setQueryData(key, page);
      },
    },
    invalidate: ({ id }) => [qk.clientes.all, qk.clientes.ficha(id), qk.catalog.contacts(), qk.personas.counts()],
  });

  function handleRestore(row: ArchivadoRow) {
    restore.mutate({ id: row.id }, { onSuccess: () => toast.success(`«${row.name}» volvió a Clientes`) });
  }

  const giroItems = [{ value: ALL, label: ARCHIVADOS_ALL_GIROS }, ...data.giros.map((giro) => ({ value: giro, label: giro }))];
  const filtered = filters.q.trim() !== "" || filters.giro !== null;
  const pendingId = restore.isPending ? restore.variables?.id : null;

  return (
    <section data-slot="clientes-archivados" className={cn("flex min-w-0 flex-col gap-4", className)}>
      <p className="text-sm text-muted-foreground">{ARCHIVADOS_NOTE}</p>
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <label htmlFor={searchId} className="sr-only">
            Buscar cliente archivado
          </label>
          <Input
            id={searchId}
            type="search"
            placeholder="Buscar cliente"
            value={text}
            onChange={(event) => handleQuery(event.target.value)}
          />
        </div>
        <Select items={giroItems} value={filters.giro ?? ALL} onValueChange={(next) => handleGiro(next as string | null)}>
          <SelectTrigger aria-label="Giro" className="w-full sm:w-56">
            <SelectValue placeholder={ARCHIVADOS_ALL_GIROS} />
          </SelectTrigger>
          <SelectContent>
            {giroItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-card)]">
        <Table className="text-[12.5px]">
          <caption className="sr-only">Clientes archivados</caption>
          <TableHeader>
            <TableRow className="bg-muted hover:bg-muted">
              <TableHead className="min-w-56">Cliente</TableHead>
              <TableHead>Giro</TableHead>
              <TableHead className="text-right">Proyectos</TableHead>
              <TableHead className="min-w-40">Último proyecto</TableHead>
              <TableHead>Archivado el</TableHead>
              <TableHead className="w-28">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.rows.map((row) => (
              <TableRow key={row.id} data-cliente-id={row.id}>
                <TableCell>
                  <div className="flex min-w-0 items-center gap-3">
                    <ProjectThumb name={row.name} src={row.coverUrl} />
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-semibold text-foreground">{row.name}</span>
                      {row.legalName ? <span className="truncate text-xs text-muted-foreground">{row.legalName}</span> : null}
                    </div>
                  </div>
                </TableCell>
                <TableCell>{row.industry ?? <span className="text-muted-foreground">—</span>}</TableCell>
                <TableCell className="text-right font-mono">{row.projectCount}</TableCell>
                <TableCell>
                  {row.lastProject ? (
                    <Link href={`/proyectos/${row.lastProject.id}`} className="truncate text-foreground underline-offset-4 hover:underline">
                      {row.lastProject.name}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="font-mono text-xs">{formatShortDate(row.archivedAt)}</TableCell>
                <TableCell className="text-right">
                  {canRestore ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pendingId === row.id}
                      aria-label={`Restaurar «${row.name}»`}
                      onClick={() => handleRestore(row)}
                    >
                      Restaurar
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {data.rows.length === 0 ? (
          <EmptyState
            icon={Archive}
            title={filtered ? ARCHIVADOS_NO_MATCH : ARCHIVADOS_EMPTY}
            description={filtered ? undefined : ARCHIVADOS_EMPTY_HINT}
          />
        ) : null}
      </div>
    </section>
  );
}
