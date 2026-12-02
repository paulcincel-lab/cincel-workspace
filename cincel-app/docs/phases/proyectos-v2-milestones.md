# Proyectos v2: Prospectos, En proceso, Terminados, the new Resumen and Nuevo proyecto

Reference for GitHub milestones **Proyectos v2 Phase 0** to **Phase 7** and their issues, created 2026-11-29.

- **Source:** "Observaciones Workspace Cincel", slides 5–9 (Vista Proyectos).
- **Mocks:** Design canvas "Cincel · Proyectos (Observaciones 5–9)", https://claude.ai/artifact/WHyk2UPVMmNFy7VrrXvbuZ. Frames: `Main` (Proyectos · En proceso, slide 6), `Proyecto` (Vista de un proyecto, slide 7), `NuevoProyecto` (Nuevo proyecto, slide 8), `Prospectos` (Proyectos · Prospectos, slide 9).
- **Design system:** "Cincel", https://claude.ai/artifact/1XSbxkFNtTdDG8qxNNRpLz. Its README section "Proyectos (proposal …)" and 18 new components (JornadaCard, TopBar, SectionTabs, KpiTile, TrendCard, FilterBar, ProjectTable, ProgressBar, AvatarGroup, ProjectProgressCard, PhotoCarousel, InfoCard, TeamCard, NextUpList, ActivityTimeline, Stepper, OptionCard, Dropzone) and tokens `primary-tint`, `primary-border`, `secondary-border` are the visual contract.

## Status

Proyectos v2 is on for everyone. The five flags (`PROYECTOS_SECCIONES_ENABLED`, `PROSPECTOS_ENABLED`, `RESUMEN_V2_ENABLED`, `NUEVO_PROYECTO_V2_ENABLED`, `TOPBAR_ENABLED`) and `lib/proyectos-v2/flags.ts` are gone; the new screens are the only ones. The owner decided to turn it on without the performance gate (#1218), so the baseline in `docs/perf/route-budgets.md` stays the reference for later measurements. Existing flows, their data and the default flow are unchanged. User guide: `docs/proyectos-usuario.md`.

## Goal

The Proyectos area covers a project's whole life: a **prospecto** that is quick to register and to delete, a project **en proceso** with its photo, team and progress, and a **terminado** archive. A project's Resumen shows its photos, key facts, client and team next to the progress it already shows. A new project is created in a 4-step page that captures everything the Ficha needs.

## What already exists (reuse, don't rebuild)

- **Data:** `core.projects` has `project_type` (free text), address, `start_date`, `end_date`, `origin` + `origin_staff_id` ("Quién trajo el proyecto"), `manager_id` (Responsable), `coordinator_id`, `contract_amount_mxn`, `cover_drive_file_id` (used only by the portal), `project_members`, `project_progress_snapshots` (daily %), `history_events`. Status is `activo | pausado | completado | cancelado`; lists show only `activo | pausado`.
- **Data loading:** `loadProyectosPage` (`lib/loaders/proyectos.ts`, at most 8 statements, `tests/db/proyectos-list-resumen.test.ts`), the project page's 4 parallel prefetches (shell, resumen, resumenSummary, history), `qk.proyectos.*`, `prefetch` + `<Hydrate>`, `useActionMutation`.
- **UI:** `PageStyleLayout` with Visual / Esencial / Analítico for the list and the Resumen; the Visual Resumen already has the progress ring, Etapa actual, "Siguiente", the status donut, Avance por etapa, Equipo y carga, Lo que sigue and Actividad reciente.
- **Shell:** the Jornada card (`TimeClock`, `time_entries`, Ajustes › Control de horario with `hoursPerDay` and `requiredFrom`), the Etapas group in the sidebar, ⌘K (`CommandPalette`), `AvatarMenu`. There is no desktop top bar.
- **Kit:** `KpiTile`/`KpiRow`, `KpiWidget`, `Sparkline`, `ProgressRing`, `LoadBar`, shadcn `progress`, `PersonAvatar`, shadcn `AvatarGroup`, `StatusChip`, `EtapaBadge`, `FiltersBar`, `EstiloSwitch`, `DataTable`, `GroupedTable`, `RowActionsMenu`, `QuickAddRow`, `EditableCell`, `WizardStepper`, `ActivityFeedWidget`, `TeamLoadWidget`, `StatusDonutWidget`, `AttachmentPicker`, `FormDialog`.

## Decisions (with the default taken)

| # | Decision | Default |
|---|----------|---------|
| P1 | Sections vs Estilos | Superseded (2026-12-02): Proyectos has one experience, the one on the slides and the Cincel design system. The Visual / Esencial / Analítico options are removed from every Proyectos view and the old project screens are gone. The section tabs (Prospectos · En proceso · Terminados), the KPI tiles with the trend card, the filter bar and the project table are the only markup. |
| P2 | What a prospect is | A `projects` row with status `prospecto`: no Drive folders, no etapa, no tasks until it is promoted. Promotion keeps the same id and history. |
| P3 | Who sees Prospectos | New capability `canManageProspects`: Administrador and Dirección by default, grantable to a puesto in Ajustes › Permisos. Without it the tab is hidden and the loader returns nothing. |
| P4 | Deleting a prospect | Soft delete (`deleted_at`) with a "Prospecto borrado · Deshacer" toast for 6 s; no confirmation dialog. Purge works as today. |
| P5 | Terminados | Status `completado`. `cancelado` appears behind an "Incluir cancelados" filter. "Reabrir" sets `activo`. Pausar / Reanudar / Marcar como terminado live in the row's ⋯ menu (today there is no UI for them). |
| P6 | Cover photo | `cover_drive_file_id`: the photo set as cover, else the newest Fotos de obra photo, else initials. Served by a cached thumbnail route; never a Drive call per row at render. |
| P7 | Fotos de obra storage | A "Fotos de obra" subfolder of the project's internal Drive folder (created on demand). No new storage service. |
| P8 | Nuevo proyecto | A page at `/proyectos/nuevo`; `?nuevo=1` redirects there. Step 1 is the slide (Información general plus Imagen, Etapa inicial, Responsable and Equipo de apoyo). Step 2 Alcance y etapas: flujo, etapa inicial and its fases (today's dialog fields). Step 3 Equipo: responsable, coordinador, equipo de apoyo with their current load. Step 4 Confirmación: summary and "Crear proyecto". The draft lives in a page-scoped Zustand store. |
| P9 | Desktop top bar | New `TopBar` above the content on ≥ 768 px: search field (opens `CommandPalette`), notifications bell with a dropdown of the Bandeja, apps menu (company links from Ajustes › General plus Drive, Calendar and Gmail) and the account menu (`AvatarMenu` moves here; the sidebar user block goes). `MobileTopBar` stays. |
| P10 | Team load level | From the members' load against `staff.capacity`: Baja under 60 %, Media 60–90 %, Alta over 90 %. Hidden when no member has a capacity (ADR 0006). |
| P11 | Actividad reciente | The project's own events plus its tasks' status changes and completions and Drive uploads (logged as `history_events` from now on). Three are shown; "Ver actividad completa" opens the existing history. |
| P12 | Project type | New enum `project_kind` `residencial | comercial | oficinas | otro`, backfilled from `project_type`; `project_type` stays as free text for the "Otro" detail. |
| P13 | Project Tareas tab | Removed (2026-12-02): the project page has no Tareas tab and no "+ Nueva tarea" header button. A project's tasks are on the main Tareas page filtered by project, `/tareas?proyecto=<id>`; the Resumen "Ver tareas →" link and the open/overdue chips point there, and `/proyectos/<id>/tareas` redirects. Tabs: Resumen, Cronograma, Archivos, Clientes (when allowed), Ficha. |
| P13 | Prospect value | New `estimated_value_mxn`, visible with `canManageProspects`. `contract_amount_mxn` stays the admin-only contract amount. |

## Data model (Phase 0, one generated migration)

- `project_status` gains `prospecto`.
- New enums: `prospect_stage` (`en_revision | propuesta_enviada | seguimiento`), `project_kind` (`residencial | comercial | oficinas | otro`), `project_scope` (`diseno | construccion | diseno_construccion | decoracion`).
- `projects` new columns: `prospect_stage`, `estimated_value_mxn numeric(14,2)`, `next_step_on date`, `next_step_note text` (≤ 140), `project_kind`, `surface_m2 numeric(10,2)`, `scope`, `description text` (≤ 500), `promoted_at`, `closed_at`, `cover_updated_at` (versions the thumbnail URL), `photos_folder_id text`.
- `drive_thumbs` (cache): `drive_file_id`, `width`, `content_type`, `bytes`, `etag`, `fetched_at`; primary key `(drive_file_id, width)`. Only if `lib/portal/cover.ts` doesn't already cache.
- Index: `projects (status, updated_at desc) where deleted_at is null`.

## Delivery model

Same as Soporte and Calendario. Phase 0 lands the schema, types, capability, query keys, typed stubs, flags and tokens, and measures today's performance. Phases 1–6 are coded at the same time against the stubs; component issues in Phase 1 are referenced as "Uses #n", a pointer, not a blocker. During delivery each phase flipped its own flag in `lib/proyectos-v2/flags.ts` (`PROYECTOS_SECCIONES_ENABLED`, `PROSPECTOS_ENABLED`, `RESUMEN_V2_ENABLED`, `NUEVO_PROYECTO_V2_ENABLED`, `TOPBAR_ENABLED`). In Phase 7 (#1220) the flags were turned on and then removed together with what the new screens replaced; see Status.

## Milestones and issues

Milestones **#102–#109**, issues **#1197–#1220**, labels `proyectos-v2:0` to `proyectos-v2:7`.

### Phase 0: Contracts and baseline (milestone #102)
- #1197 [BE]: Proyectos v2 contracts: migration, types, capability, query keys, typed stubs, flags and tokens
- #1198 [PERF]: Proyectos v2 baseline: measure today's Proyectos list, project page and new-project flow before any change

### Phase 1: Design system components (milestone #103)

| Issue | Design-system components | Built from |
|---|---|---|
| #1199 | KpiTile (icon, selected), TrendCard, SectionTabs | `KpiTile`/`KpiWidget`, `Sparkline`, `ProjectSectionNav` |
| #1200 | ProjectThumb, AvatarGroup, MemberChip, ProgressBar tones, FilterBar | shadcn `AvatarGroup` + `PersonAvatar`, shadcn `progress`/`LoadBar`, `FiltersBar`, `EstiloSwitch` |
| #1201 | ProjectProgressCard, PhotoCarousel, InfoCard, TeamCard, NextUpList, ActivityTimeline | `ResumenVisualLayout` hero, `ProgressRing`, `TeamLoadWidget`, `ActivityFeedWidget` |
| #1202 | Stepper, OptionCard and ChipRadio, Dropzone | `WizardStepper`, shadcn `radio-group`, `AttachmentPicker`, `PortalUploader` |
| #1203 | `docs/design-system.md` catalog, ADR 0008 | — |

### Phase 2: Shell (milestone #104)
- #1204 [FE]: Sidebar: Jornada card and Etapas list per the design system (coordinates with #1193)
- #1205 [FE/BE]: Desktop top bar: search, notifications, apps and account menu

### Phase 3: En proceso y Terminados (milestone #105)
- #1206 [BE]: Proyectos list: sections and counts, portfolio trend, cover URLs, team per row and status actions
- #1207 [BE]: Cached cover thumbnail route and setting a project's cover photo
- #1208 [FE]: Proyectos En proceso: section tabs, KPI tiles and trend, photos and team, row actions
- #1209 [FE]: Proyectos Terminados section

### Phase 4: Prospectos (milestone #106)
- #1210 [BE]: Prospectos: quick create, edit, delete with undo, promote to En proceso, list with KPIs and potential value
- #1211 [FE]: Prospectos section: KPIs, potential value, quick-add row, inline edits and delete with undo

### Phase 5: Resumen del proyecto (milestone #107)
- #1212 [BE]: Resumen data: Información general, client contact, Fotos de obra, merged activity and team load level
- #1213 [FE]: Resumen per the proposal: progress and photos, key facts, client and team, status and next steps, activity
- #1214 [BE/FE]: Fotos de obra: upload to the project's Drive folder, gallery in Archivos, set as cover
- #1215 [BE/FE]: Ficha: edit the new project fields with a validated update

### Phase 6: Nuevo proyecto (milestone #108)
- #1216 [BE]: Create project v2: one validated action for every field, flow-aware Etapa inicial (fixes #1165)
- #1217 [FE]: Nuevo proyecto page: 4-step wizard with Información general, Alcance y etapas, Equipo and Confirmación

### Phase 7: Performance gate and cleanup (milestone #109)
- #1218 [PERF]: Proyectos v2 performance gate: measure every new view against the baseline
- #1219 [TEST]: Proyectos v2 browser e2e on the dev site and Playwright specs
- #1220 [DOCS/OPS]: Proyectos v2: flags on, remove what the new screens replaced, docs (done; #1218 skipped by owner decision)

## Shared

**Reuse.** Use the components each issue names. Extend an existing component with a prop or a `cva` variant before creating one; plain shadcn, no custom-colored wrappers. New shared parts go in `components/widgets/*` (per-style) or `components/patterns/*`, each documented in `docs/design-system.md`.

**Data stack.**
- Page data: loader in `lib/loaders/*`, page-data action in `lib/actions/page-data/*`, `queryOptions` in `lib/query/options/*`, `prefetch` + `<Hydrate>` on the server, `useSuspenseQuery` on the client.
- Writes: server actions returning `ActionResult`, called through `useActionMutation` with `invalidate`, `setData` or `optimistic`.
- UI state: Zustand stores in `lib/stores/*`, read through selectors.
- Never: `router.refresh`, effect-based fetches, `initialX` state copies, `setInterval` data polling, new React contexts, `estilo` in a query key. `scripts/check-data-patterns.mjs` green.

**Performance (no regression).** Every view is measured against the Phase 0 baseline on the same dev deployment and data, and must not be slower:
- one page-data call per view; other sections are separate cached queries prefetched on hover or focus, never a waterfall;
- statement counts asserted in DB tests (the list stays at most 8);
- payload and first-load JS reported before and after;
- no new polling (the top bar reuses the 60 s shell badges GET);
- thumbnails from the cached cover route with `width`/`height` set and `loading="lazy"` below the fold;
- sparklines as server-rendered SVG; recharts only through `components/widgets/charts/lazy.tsx`;
- dates through `lib/dates/zoned-formatters.ts`.

**UI.** Tokens only; one markup under `/proyectos` (no `StyleView`, `PageStyleLayout` or `useStyle` branch); motion off under `prefers-reduced-motion`; no font weight above 600; axe clean in light and dark; 390 px with no horizontal page scroll; Spanish sentence case; Vitest, typecheck and lint green.

**Backend.** Zod input; `ActionResult` for every user-facing write; role, capability and ownership re-checked in the action; a DB test as a viewer without access for every page-data action; history events for every change a person makes.

**Testing.** CI runs lint, build and unit tests only. DB and Playwright tests run locally; the browser e2e runs in Chrome on the dev site (Phase 7).
