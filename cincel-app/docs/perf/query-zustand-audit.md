# TanStack Query and Zustand audit, and "Cargar más" on task lists

Issue 1051. Audit of the screens touched since Estilos (#1020) against the data rules in `docs/specs/query-migration/plan.md`, `zustand.md` and `scripts/check-data-patterns.mjs`, plus cursor paging on every task list.

## Audit table

| Screen | Finding | Fix | PR |
|---|---|---|---|
| Proyecto · Tareas tab | Loaded every task of the project (`qk.proyectos.tab(id,'tareas')`) and filtered estado, responsable, search and "Ocultar completadas" on the client. | Counts come from the server summary `qk.proyectos.tareasSummary(id,{responsable,q})`. Rows come from `qk.tareas.list(f)`, 30 per page with "Cargar más (n restantes)", filtered on the server. The page prefetches the summary and the first page. Apoyo edits patch the `InfiniteData` pages. | #1052 |
| Proyecto · Tareas tab | Search filtered on every keystroke over the full list. | The input stays local, the URL updates after a 300 ms debounce, and the debounced value keys the server search. | #1052 |
| Proyectos · Analítico (expanded rows) | Rows sorted on the client over loaded pages, so "Cargar más" reordered rows already on screen. | The server sorts (`orderBy: "vence"`); the client sort is gone. | #1052 |
| Proyectos · Analítico (expanded rows) | "Abiertas" and "vencidas" counts computed from loaded rows. | "Abiertas" comes from the page `total`, "vencidas" from the portfolio row. | #1052 |
| Proyectos · Analítico | "Expandir todo" mounted one `useInfiniteQuery` per project (N requests). | `prefetchTareasListFirstPages` sends one `getTareasListFirstPages` request (up to 50 lists) and seeds each `qk.tareas.list(f)`. | #1052 |
| Mi espacio · Analítico | Closed tasks read through a full `fetchMyTasksAction`, filtered on the client, always enabled. | Closed tasks page on the server (30 a page, "Cargar más"), enabled only while shown; a count summary serves the hidden case. | #1052 |
| Mi espacio (all styles) | Open tasks read in full, closed ones dropped in JS. | SQL filter `mostrar: "abiertas"`. | #1052 |
| Tareas · Lista and Analítico groups | Page size 50, no remaining count. | `TAREAS_LIST_PAGE_SIZE` is 30, "Cargar más (n restantes)" from the page total. | #1052 |
| Resumen (all styles) | KPIs, "Carga del equipo", "Tramos y fases" and "Tareas por etapa" read the full task list. | `qk.proyectos.resumenSummary(id)` serves the numbers; "Tareas por etapa" pages per group through `tareasListInfiniteOptions`. | #1053 |
| Mi espacio · Resumen of open tasks | One full read. | Server summaries plus Cargar más. | #1053 |
| `TareasAnalitico` | `useEffect → refetch(` for the group retry. | Removed; retry refetches from the page. | #1053 |
| Proyecto Ficha · Tareas section | Loaded every task. | Paged in the loader and repository ("30 de N tareas", Cargar más). | #1151 |
| Zustand (all screens) | No component subscribes to a whole store; stores hold UI state only. | Guard rule keeps it that way. | #1052 |
| staleTime and refetch | Catalog, staff and status lists use `STALE.catalog` (5 min); screens use 30 s with `keepPreviousData`; mutations invalidate prefix families, never `qk.tareas.all`, except tramo start and subtask create; `refetchOnWindowFocus` is off in `makeQueryClient`. | No change. | none |
| Re-renders | `ProjectsAnaliticoLayout` `rowDetail` / `isRowMuted` and the `TareasLista` selection memo were already stable on main. | No change. | none |

## Pattern rules

In `scripts/check-data-patterns.mjs`, enforced by `tests/guards/query-patterns.guard.test.ts`:

- a Zustand hook called without a selector;
- a `queryFn` that awaits an `*Action` and filters the result on the client;
- a sort over `useInfiniteQuery` pages (a sort that keeps the server order carries `// data-patterns: server-order`);
- a full task read in the Proyecto · Resumen;
- the converted task lists must page through `tareasListInfiniteOptions`.

## Measurements

Production build, demo seed, admin, Analítico, 3 loads each, Playwright network log, machine loaded (load average 2 to 5). On the demo seed every list fits in its first page, so rows on screen match main; the gain grows with the number of tasks (main's payload grows with every task, the new one with the number of groups).

| Page | Requests after first paint | Data | Document | Table rows | Load (networkidle) |
|---|---|---|---|---|---|
| `/tareas` (Analítico) | 4 | 9 to 20 KB | 86 KB | 50 | 1.8 to 2.4 s |
| `/proyectos` (Analítico) | 1 | under 1 KB | 61 KB | 6 | 1.1 to 1.3 s |
| `/proyectos/[id]/tareas` | 0 | none | 66 KB | 9 | 1.3 to 1.5 s |
| `/proyectos/[id]` Resumen, Visual and Esencial | 0 | none | 80 KB on main, 64 KB now | 5 and 0 | about 1.0 s both |
| `/proyectos/[id]` Resumen, Analítico | 1 on main, 0 now | under 1 KB | 80 KB on main, 75 KB now | 18 | about 1.1 s both |
| `/mi-espacio` (Analítico) | 5 | 1 to 3 KB | 83 KB on main, 88 KB now | 28 | about 1.1 s both |

Before and after, by behaviour: the project Tareas tab went from every task of the project in the HTML to the summary plus 30 rows; "Expandir todo" went from N requests to 1; Mi espacio no longer reads all my tasks a second time for completed ones; Lista and Analítico first pages went from 50 rows to 30.

## Still to measure in the browser

- React Profiler commits per cell edit on Tareas Analítico and Proyectos Analítico (before and after row memoization).
- First-load JS per route on a production build.
- Behaviour with a project of more than 30 tasks: Cargar más counts, optimistic edit in a paged list.
- The remaining `check-data-patterns.mjs` hits outside the task lists (PermisosSettings, DocumentReader, EquivalenciasStep, DriveBrowser, DataTable, CellEditor, permissions-actions).

## Prefetch research (decisions to confirm with numbers)

- Second page: do not prefetch on render. "Cargar más" is explicit and the first page is the budget. Prefetch on hover or focus of the button only if measurements show a wait.
- Server prefetch scope: the visible style and the first page only (the project tab prefetches the summary and the first page for the URL's filters; Analítico seeds the first three tramo groups). Nothing for collapsed groups.
- Cache times: screen keys are 30 s stale with the default `gcTime` (5 min), so going back to Tareas within 5 minutes paints from cache and refetches in the background; catalog keys use `STALE.catalog`.
- Hover prefetch: the sidebar's hover prefetch (`lib/shell/nav-prefetch.ts`) covers Tareas, Inicio and Mi espacio. Measure the saving on the quiet machine before adding it for Proyectos or the task sheet.
