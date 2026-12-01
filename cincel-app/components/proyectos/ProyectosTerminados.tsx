"use client";

import { useMemo, useRef, useState } from "react";
import { useQueries, useSuspenseQuery, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { TerminadosWidget } from "@/components/widgets/TerminadosWidget";
import { archiveProjectAction, setProjectStatusAction } from "@/lib/actions/projects-actions";
import { resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { useActionMutation } from "@/lib/query/mutation";
import { qk } from "@/lib/query/keys";
import { terminadosOptions } from "@/lib/query/options/proyectos";
import { selectCurrentUser, useSessionStore } from "@/lib/stores/session-store";
import {
  selectTerminadosCursors,
  selectTerminadosIncluirCancelados,
  selectTerminadosQuery,
  selectTerminadosResponsable,
  useTerminadosUi,
} from "@/lib/stores/terminados-store";
import type { SectionCounts, TerminadoRow, TerminadosFilters, TerminadosPageData } from "@/lib/types/proyectos-v2";

/** How long typing waits before the search reaches the query key. */
const SEARCH_DEBOUNCE_MS = 300;

type ReopenVars = { id: string };
type UndoVars = { id: string; was: TerminadoRow["status"] };
type Snapshot = {
  pages: Array<[readonly unknown[], TerminadosPageData | undefined]>;
  counts: SectionCounts | undefined;
};

const TERMINADOS_PREFIX = ["proyectos", "terminados"] as const;

/** Takes a project out of every cached Terminados page and moves one from Terminados to En proceso in the counts. */
function removeFromTerminados(qc: QueryClient, id: string): Snapshot {
  const pages = qc.getQueriesData<TerminadosPageData>({ queryKey: TERMINADOS_PREFIX });
  const counts = qc.getQueryData<SectionCounts>(qk.proyectos.counts());
  let wasCompleted = false;
  for (const [key, data] of pages) {
    if (!data) continue;
    const hit = data.rows.find((row) => row.id === id);
    if (!hit) continue;
    wasCompleted = hit.status === "completado";
    qc.setQueryData<TerminadosPageData>(key, { ...data, rows: data.rows.filter((row) => row.id !== id) });
  }
  if (counts && wasCompleted) {
    qc.setQueryData<SectionCounts>(qk.proyectos.counts(), {
      ...counts,
      terminados: Math.max(0, counts.terminados - 1),
      en_proceso: counts.en_proceso + 1,
    });
  }
  return { pages, counts };
}

function restore(qc: QueryClient, snap: Snapshot): void {
  for (const [key, data] of snap.pages) qc.setQueryData(key, data);
  if (snap.counts) qc.setQueryData(qk.proyectos.counts(), snap.counts);
}

/** The keys a status change touches: the sections, the portfolio list and the project's own pages. */
function statusInvalidations(id: string) {
  return [
    TERMINADOS_PREFIX,
    qk.proyectos.counts(),
    qk.proyectos.trend(),
    qk.proyectos.list(),
    qk.proyectos.detail(id),
    qk.shell.projects(),
    qk.catalog.projectOptions(),
    qk.inicio(),
  ] as const;
}

/**
 * `/proyectos?seccion=terminados` (#1209, plan P5): closed projects in the
 * three Estilos. The first page is `qk.proyectos.terminados(f)`, prefetched
 * by the page and hovered tab; "Cargar más" opens the next cursor pages as
 * the same query with `cursor` in the key. `estilo` is never in a key, so
 * switching Estilo does not refetch. "Reabrir" moves the project back to En
 * proceso with an optimistic update and an undo toast.
 */
export function ProyectosTerminados() {
  const q = useTerminadosUi(selectTerminadosQuery);
  const responsable = useTerminadosUi(selectTerminadosResponsable);
  const incluirCancelados = useTerminadosUi(selectTerminadosIncluirCancelados);
  const cursors = useTerminadosUi(selectTerminadosCursors);
  const setQuery = useTerminadosUi((s) => s.setQuery);
  const setResponsable = useTerminadosUi((s) => s.setResponsable);
  const setIncluirCancelados = useTerminadosUi((s) => s.setIncluirCancelados);
  const loadMore = useTerminadosUi((s) => s.loadMore);

  const user = useSessionStore(selectCurrentUser);
  const canReopen = useMemo(() => (user ? resolveProjectsCapabilities(user).canArchiveProject : false), [user]);

  const filters: TerminadosFilters = useMemo(() => ({ q, responsable, incluirCancelados }), [q, responsable, incluirCancelados]);
  const first = useSuspenseQuery(terminadosOptions(filters)).data;
  const more = useQueries({
    queries: cursors.map((cursor) => terminadosOptions({ ...filters, cursor })),
  });

  const rows = useMemo(() => {
    const seen = new Set<string>();
    const all: TerminadoRow[] = [];
    for (const page of [first, ...more.map((m) => m.data)]) {
      for (const row of page?.rows ?? []) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        all.push(row);
      }
    }
    return all;
  }, [first, more]);

  const last = more.length > 0 ? more[more.length - 1] : null;
  const nextCursor = last ? (last.data ? last.data.nextCursor : undefined) : first.nextCursor;
  // A page still loading (or failed) keeps the button, so it can be retried.
  const hasMore = nextCursor !== null;
  const loadingMore = Boolean(last && last.isFetching);

  function handleLoadMore() {
    if (last && !last.data) {
      void last.refetch();
      return;
    }
    if (typeof nextCursor === "string") loadMore(nextCursor);
  }

  const responsables = useMemo(() => {
    const byId = new Map<string, string>();
    for (const row of rows) if (row.managerId && row.managerName) byId.set(row.managerId, row.managerName);
    return [...byId].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [rows]);

  // Typing is local; the key changes after a pause.
  const [text, setText] = useState(q);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  function handleQuery(next: string) {
    setText(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setQuery(next), SEARCH_DEBOUNCE_MS);
  }

  const undo = useActionMutation<UndoVars, { id: string }>(
    async ({ id, was }) => {
      if (was === "cancelado") {
        const result = await archiveProjectAction(id, "cancelado");
        return result.ok ? { ok: true as const, data: { id } } : result;
      }
      return setProjectStatusAction({ id, change: "terminar" });
    },
    {
      invalidate: ({ id }) => statusInvalidations(id),
      errorContext: { entity: "project" },
    },
  );

  const reopen = useActionMutation<ReopenVars, { id: string }, Snapshot>(
    ({ id }) => setProjectStatusAction({ id, change: "reabrir" }),
    {
      optimistic: {
        onMutate: async (qc, { id }) => {
          await qc.cancelQueries({ queryKey: TERMINADOS_PREFIX });
          return removeFromTerminados(qc, id);
        },
        rollback: restore,
      },
      invalidate: ({ id }) => statusInvalidations(id),
      errorContext: { entity: "project" },
    },
  );

  function handleReabrir(row: TerminadoRow) {
    reopen.mutate(
      { id: row.id },
      {
        onSuccess: () =>
          toast.success(`«${row.name}» volvió a En proceso`, {
            action: { label: "Deshacer", onClick: () => undo.mutate({ id: row.id, was: row.status }) },
          }),
      },
    );
  }

  return (
    <TerminadosWidget
      rows={rows}
      kpis={first.kpis}
      query={text}
      onQueryChange={handleQuery}
      responsable={responsable}
      responsables={responsables}
      onResponsableChange={setResponsable}
      incluirCancelados={incluirCancelados}
      onIncluirCanceladosChange={setIncluirCancelados}
      onReabrir={canReopen ? handleReabrir : undefined}
      hasMore={hasMore}
      loadingMore={loadingMore}
      onLoadMore={handleLoadMore}
    />
  );
}
