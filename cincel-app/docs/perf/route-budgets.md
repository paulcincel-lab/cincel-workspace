# Route budgets and measurement

Issue 922. The staff app has to feel instant on the dev deployment. This page lists the budgets, what the code does to meet them, and how an operator measures them before and after a deploy.

## Budgets

| What | Budget | Where |
| --- | --- | --- |
| Sidebar navigation between main pages (warm) | under 500 ms | Inicio, Tareas, Proyectos, Personas, Mi espacio, Ajustes |
| TTFB of `/inicio` | under 300 ms | cold load, signed in |
| LCP of `/inicio` | under 1.5 s | cold load, signed in, 1440 × 900 |
| `/calendario` month payload | at most 150 KB | range items capped at 3 per day in Mes, 12 in Semana, 200 in Día; no notes or descriptions |
| `/calendario` range loader | at most 4 repository reads (days, items and KPIs in one parallel group, plus the viewer's own load); each read is one or two SQL statements; p95 250 ms on the 5 000-task seed | measured by an operator; the unit guard checks the payload and the read count |
| First-load JS per route | reported, and the largest routes go down | every main page |

`tests/guards/calendario-perf.guard.test.ts` checks the `/calendario` payload budget, the item shape and the loader's reads with no database. `scripts/perf/measure-routes.mjs` checks the first three and exits 1 when one is missed.

## What the code does

**One session lookup per render.** The staff layout, the nav items, the page and every action it awaits each called `getSession()`, and each call read the `sessions` row joined to `staff` again. On `/inicio` that was about 12 identical lookups per request: the layout, the appearance cookie, the Tareas, Proyectos, Personas and Biblioteca nav items, `fetchMyTodayAction`, the page, the first-login check and `fetchInicioAction`. `lib/auth/session.ts` now wraps the token lookup and the access checks in React `cache()`, so a render does the lookup once. Route handlers and Server Action requests have no render cache and still read the row on every call. The Google re-check, when it keeps access, reads the row again past the cache so a new role applies straight away.

**An index for Inicio's status feeds.** `listStatusEvents` (Inicio KPIs) and `listTaskTrendSource` (the weekly pace) read every `cambio` of the `status` field since a date, across all rows of an entity. The only index that fit was `(entity, entity_id, event_at)`, and it can't serve a range on `event_at` without `entity_id`, so both queries scanned every task change. Migration `0030_history_change_feed_index` adds the partial index `idx_history_events_change_feed` on `(entity, field, event_at) WHERE kind = 'cambio'`. The migration runs automatically on deploy.

**Charts load on demand.** recharts is the largest client library of the widget set. `DistributionWidget` (the donut) and `LineSeriesWidget` (the weekly pace) now import their chart through `components/widgets/charts/lazy.tsx`, so recharts is its own chunk instead of part of the first-load JS of Inicio, Tareas (calendar), Proyectos (files) and the widget pages. The server still renders the chart's box, the donut's `role="img"` label is there at once, and the placeholder keeps the chart's size so nothing moves. `tests/guards/charts-lazy.guard.test.ts` fails if a new static import of recharts or the shadcn chart wrapper appears outside the chart modules.

**The assistant loads on demand.** The assistant sheet (chat transport, markdown, charts, tool summaries) loads the first time it opens, and starts loading when the button is hovered or focused (`AssistantLauncher`, shared with issue 916).

**Prefetch on intent.** Main sidebar links use `unstable_dynamicOnHover`. In production, `Link` prefetches a page's static shell and its `loading.tsx` while the link is on screen. Hovering a main page also fetches its full payload, so the click usually renders with no wait on the server.

**Warm revisits.** `next.config.ts` sets `experimental.staleTimes.dynamic` to 30 s. Going back to a page seen in the last 30 s reuses its payload. Server Actions that call `revalidatePath` and `router.refresh()` still drop it right away, so your own edits show at once. A teammate's change can take up to 30 s to show on a page you revisit, the same as any page left open.

**Skeletons on every route.** `app/(staff)/loading.tsx` renders `RouteLoading`, which picks the skeleton for the page being opened (`lib/ui/route-states.ts`). Mi espacio, Vacaciones and both Ajustes groups have their own. A click shows the skeleton at once while the server renders.

## How to measure

You can't run these from CI. They need the dev deployment and a signed-in session. Never point them at a production database.

### First-load JS from the build

```bash
cd cincel-app
npm ci
npx next build             # the route list and the chunks in .next/
npm run analyze            # next experimental-analyze: module graph and chunk sizes per route
```

Write down the first-load JS of `/inicio`, `/tareas`, `/proyectos`, `/personas`, `/mi-espacio` and `/ajustes` before and after. `measure-routes.mjs` below also reports the JS each page downloads on its first load in a real browser (transfer and decoded size). That number counts what the user actually waits for, so use it for the issue.

### Live timings

1. Sign in to the dev deployment as an administrator (the widest data scope, so the slowest Inicio).
2. In devtools, Application → Cookies, copy the value of `cincel_session`.
3. From `cincel-app/`, with Playwright's Chromium installed (`npx playwright install chromium`):

   ```bash
   PERF_BASE_URL=https://<dev deployment> \
   PERF_SESSION=<cookie value> \
   PERF_RUNS=5 PERF_JSON=perf-after.json \
   npm run perf:routes
   ```

   For each route it prints the median TTFB, LCP, first-load JS (KB transferred and decoded), the number of JS files, and the warm sidebar transition into it from the previous route. The transition is measured after a hover, the way people use the sidebar.
4. Run it once on the build before this change (`PERF_JSON=perf-before.json`) and once after. Post both tables on issue 922.

The script only opens pages and clicks sidebar links. It never writes data. The session cookie gives full access to that account: don't paste it into the issue, and sign out afterwards to end the session.

## Proyectos v2 baseline

Issue 1198. Proyectos v2 (`docs/phases/proyectos-v2-milestones.md`) must not be slower than the views it replaces. This section records today's numbers. Every Proyectos v2 PR and the performance gate (#1218) compare against them. Proyectos v2 was turned on without that gate (owner decision), so these numbers are the reference for any later measurement.

**Budget.** No Proyectos v2 view may exceed its baseline by more than 10 % on any measured number. Warm sidebar navigation into Proyectos stays under 500 ms.

### Reference

| Item | Value |
| --- | --- |
| Commit | `a1dcfde` (main, before Proyectos v2) |
| Flags | the five flags in `lib/proyectos-v2/flags.ts` off (the flags were later removed: Proyectos v2 is always on) |
| Data set | pendiente (the 5 000-task seed or a copy of dev) |
| Date | pendiente |
| Signed in as | an administrator |

### Method

1. Deploy `a1dcfde` to dev with the five Proyectos v2 flags off. Sign in as an administrator and copy the `cincel_session` cookie value (never paste it into an issue; sign out afterwards).
2. From `cincel-app/`, for each Estilo (Visual, Esencial, Analítico; set the viewer's Estilo before each run) run:

   ```bash
   PERF_BASE_URL=https://<dev deployment> PERF_SESSION=<cookie value> \
   PERF_RUNS=5 PERF_JSON=perf-proyectos-baseline-<estilo>.json \
   npm run perf:routes
   ```

   Record the median of 5 runs for `/proyectos`, `/proyectos/[id]` (Resumen) and the warm sidebar transition into Proyectos.
3. `npx next build` and `npm run analyze`: first-load JS of `/proyectos` and `/proyectos/[id]`.
4. Payload size of each page-data response (`getProyectosPageData` and the Resumen ones: resumen, resumenSummary, history, shell), from the network panel.
5. Time to open the Nuevo proyecto dialog, and the duration of the create-project server action.

### Statement counts (database tests)

Asserted with `countQueries` against a migrated test database (`TEST_DATABASE_URL`):

| Loader | Budget today | Test |
| --- | --- | --- |
| `loadProyectosPage` | at most 8 | `tests/db/proyectos-list-resumen.test.ts` |
| `loadProyectoShell` | at most 4 | `tests/db/proyectos-shell.test.ts` |
| `loadProyectoResumen` | at most 8 | `tests/db/proyectos-list-resumen.test.ts` |
| `loadProyectoResumenSummary` | at most 6 | `tests/db/proyectos-list-resumen.test.ts` |
| `loadProyectoHistory` (first page) | at most 3 | `tests/db/proyectos-list-resumen.test.ts` |
| `loadProyectoFicha` | at most 6 | `tests/db/proyectos-ficha.test.ts` |
| `loadProyectoCronograma` | at most 6 | `tests/db/proyectos-cronograma.test.ts` |

Measured counts: pendiente (run the database tests and record the exact number each loader sends, then tighten the budget to it).

### Measured baseline

| Measure | Visual | Esencial | Analítico |
| --- | --- | --- | --- |
| `/proyectos` TTFB (ms) | pendiente | pendiente | pendiente |
| `/proyectos` LCP (ms) | pendiente | pendiente | pendiente |
| `/proyectos` JS transferred / decoded (KB) | pendiente | pendiente | pendiente |
| `/proyectos/[id]` TTFB (ms) | pendiente | pendiente | pendiente |
| `/proyectos/[id]` LCP (ms) | pendiente | pendiente | pendiente |
| `/proyectos/[id]` JS transferred / decoded (KB) | pendiente | pendiente | pendiente |
| Warm sidebar navigation into Proyectos (ms) | pendiente | pendiente | pendiente |

| Measure | Value |
| --- | --- |
| First-load JS `/proyectos` (build, KB) | pendiente |
| First-load JS `/proyectos/[id]` (build, KB) | pendiente |
| `getProyectosPageData` payload (KB) | pendiente |
| Resumen payloads: shell / resumen / resumenSummary / history (KB) | pendiente |
| Open the Nuevo proyecto dialog (ms) | pendiente |
| Create a project, server action (ms) | pendiente |
