# Clientes v2 and Talentos v2: Clientes as its own area, the client page, the team overview and the worker profile

Reference for GitHub milestones **Clientes v2 Phase 0–2** (#111–#113) and **Talentos v2 Phase 0–2** (#114–#116) and their issues, created 2026-12-04. Clientes goes first; Talentos follows.

- **Source:** "Observaciones Workspace Cincel", slides 10–12 (Vista Talentos) and 13–16 (Vista Clientes).
- **Mocks:** Design canvas "Cincel · Observaciones (Proyectos, Clientes, Talentos)", https://claude.ai/artifact/WHyk2UPVMmNFy7VrrXvbuZ, pages **Clientes** (frames `Clientes`, `ClientesPotenciales`, `ClienteFicha`, `ClientesArchivados`) and **Talentos** (frames `Personas`, `Persona`).
- **Design system:** "Cincel", https://claude.ai/artifact/1XSbxkFNtTdDG8qxNNRpLz (Azul theme). Reuse the Proyectos v2 components: SectionTabs, KpiTile, FilterBar, ProjectTable patterns, InfoCard, TeamCard, ProgressBar, OptionCard, Dropzone, ActivityTimeline.
- **Screenshots:** `docs/specs/clientes-talentos-v2/img/`: `mock-*` are the approved slides, `frame-*` the canvas frames, `live-*` the dev site on 2026-12-04.

| Slide | Canvas frame | Today |
|---|---|---|
| ![](../specs/clientes-talentos-v2/img/mock-clientes.jpg) | ![](../specs/clientes-talentos-v2/img/frame-clientes.jpg) | ![](../specs/clientes-talentos-v2/img/live-clientes.jpg) |
| ![](../specs/clientes-talentos-v2/img/mock-potenciales.jpg) | ![](../specs/clientes-talentos-v2/img/frame-potenciales.jpg) | — |
| ![](../specs/clientes-talentos-v2/img/mock-cliente-ficha.jpg) | ![](../specs/clientes-talentos-v2/img/frame-cliente-ficha.jpg) | ![](../specs/clientes-talentos-v2/img/live-cliente-ficha.jpg) |
| (slide 14, third section) | ![](../specs/clientes-talentos-v2/img/frame-archivados.jpg) | — |
| ![](../specs/clientes-talentos-v2/img/mock-personas.jpg) | ![](../specs/clientes-talentos-v2/img/frame-personas.jpg) | ![](../specs/clientes-talentos-v2/img/live-personas.jpg) |
| ![](../specs/clientes-talentos-v2/img/mock-persona.jpg) | ![](../specs/clientes-talentos-v2/img/frame-persona.jpg) | ![](../specs/clientes-talentos-v2/img/live-persona.jpg) |

## Goal

**Clientes** is its own area with three sections: clientes activos, potenciales (quick to add, table only, no page of their own) and archivados (a database that can be restored). Each client has a page with its information, main contacts, relationship with Cincel, projects, documents and follow-up notes.

**Talentos** (the Personas area) shows the team at a glance by área, with who is active or on vacation, and each person has a full profile: vacaciones, datos generales, información laboral, habilidades, projects done at Cincel, an analysis by Chavita, prestaciones and evaluaciones.

## What already exists (reuse, don't rebuild)

- **Clients:** `core.contacts` (type `cliente | socio | proveedor`, kind `empresa | particular`, name, phone, email, website, location, acquisition channel, one `notes` text, soft delete), `contact_people` (name, role, phone, email, `is_primary`), `contact_tags`. UI: the Clientes tab of `/personas` (`components/personas/PersonasContacts.tsx`, `lib/personas/contacts*.ts`) with a table and a side drawer (Datos generales, Estadísticas, Contactos adicionales, Proyectos, Bitácora). Prospects are projects with status `prospecto` (Proyectos v2, P2).
- **People:** `staff` (puesto, capacity, `hire_date`, `leader_id`, active), `staff_profiles` (personal email, address, birth date, emergency contact, vacation days), `staff_photos`, positions and their etapas, the vacations ledger and requests (#1192 work), project members and roles. UI: `/personas` (`EquipoView`, `TeamGrid`, `EquipoAnalitico`) and `/personas/equipo/[id]` (`PersonaDetail`) with Estilos.
- **Kit:** everything Proyectos v2 added (see `docs/phases/proyectos-v2-milestones.md`), the cover thumbnail route (#1207), `PersonAvatar`, `RowActionsMenu`, `FormDialog`, `Sheet`.

## Decisions (with the default taken)

The owner confirms or changes these; issues marked `question` wait for D2, D3, D7, D8, D13 and D14.

| # | Decision | Default |
|---|----------|---------|
| D1 | Where Clientes lives | Its own sidebar item and route `/clientes` (slides 14–15 show it in the sidebar). `/personas/clientes` redirects. Personas keeps Equipo, Contratistas, Proveedores and Ubicaciones. |
| D2 | What a potencial is | **Pending.** Default: the same record as a Proyectos prospect (a project with status `prospecto`), listed in both places, with one shared estado set: Contacto, Por cotizar, Cotización, Seguimiento (today: En revisión → Por cotizar, Propuesta enviada → Cotización). Alternative: a separate lead on the client. |
| D3 | A client's estado | **Pending.** Default: the Estado column shows the client's latest project state (En curso, En pausa, Terminado) and "Activo" when the client has a project en curso or none yet; "Clientes activos" = every client not archived. |
| D4 | Archivados | New `archived_at`/`archived_by`; archive and restore; archived clients leave lists, KPIs and pickers; Eliminar stays admin-only soft delete. |
| D5 | Razón social and giro | New `legal_name` and `industry` text columns; giro suggests existing values. |
| D6 | Client photo | The latest project cover through the cached route; else initials. No client photo upload in v2. |
| D7 | Nivel de relación | **Pending.** Default: 0–100 from proyectos realizados, en curso and months since the last project; hidden if the owner prefers. |
| D8 | Documentos del cliente | **Pending.** Default: read-only list of the client's projects' "02 Cliente" Drive files, via the service account; no new Drive folder. |
| D9 | Notas | New `client_notes` log (author, date); today's `notes` becomes the first note. |
| D10 | Estilos | One experience on `/clientes` and on Personas, as Proyectos (owner decision 2026-12-02). Clientes is table only ("Solo vista en tabla"); Personas has the cards/list toggle from the slide. Today's extra Personas blocks (4-week load grid, Personas por etapa; Tareas asignadas and Actividad on the profile) stay below the new layout unless the owner removes them. |
| D11 | Naming | The sidebar item stays "Personas"; "Talentos" is the deck's section name. |
| D12 | Card numbers | "N proyectos" = active projects; "%" = carga against `staff.capacity` (ADR 0006), hidden without capacity. |
| D13 | Personal data | **Pending.** Default: address and emergency contact only for `canManagePeople` and the person; birthday (day and month), work email and phone for all staff. |
| D14 | "Datos hechos por IA" | **Pending.** Default: "Análisis de Chavita", nightly metrics from existing data (tipo de proyecto donde destaca, entregas vs plan), client rating once captured at project closing, comments from evaluations; visible to `canManagePeople`, the leader and the person; rows without data hidden. |
| D15 | Prestaciones | Catalog in Ajustes › Prestaciones, assigned per person; profile card "Bienestar Cincel". |
| D16 | Evaluaciones | New `performance_reviews` (period, date, score 1–5, feedback, reviewer); created by `canManagePeople` or the leader; the person sees their own. |
| D17 | Habilidades | Free labels per person with suggestions; edited by the person and `canManagePeople`. |
| D18 | Vacaciones card | From the existing ledger: current period total, used, available, next approved absence. |

## Data model (one migration per area, additive and nullable)

- **Clientes (#1267):** `contacts.legal_name`, `contacts.industry`, `contacts.archived_at`, `contacts.archived_by`; `client_notes`; `prospect_stage` values only after D2.
- **Potenciales (#1271):** `projects.prospect_contact_name`, `prospect_contact_phone`, `prospect_contact_email` (migration `0049`): the contact a potencial is registered with, until "Convertir en cliente" creates or links the client.
- **Talentos (#1278):** `staff_profiles.contract_type`; `staff_skills`; `benefits` and `staff_benefits`; `performance_reviews`; `project_client_ratings` only after D14.

## Phase 0 contracts (#1267, #1278)

Landed as additive, nullable schema in two generated migrations (`0047` Clientes, `0048` Talentos), typed stubs and the flags `CLIENTES_V2_ENABLED` (`lib/clientes-v2/flags.ts`) and `PERSONAS_V2_ENABLED` (`lib/personas-v2/flags.ts`), both off.

- **Decisions D1–D18** are recorded in the table above. Confirmed by default: D1, D4–D6, D9–D12, D15–D18. **Pending the owner:** D2, D3, D7, D8, D13, D14; the default of each is what the stubs and types assume.
- **D2:** `prospect_stage` keeps today's three values (`en_revision`, `propuesta_enviada`, `seguimiento`) until the owner confirms; adding `contacto` and `por_cotizar` is a later additive migration.
- **D14:** no `project_client_ratings` table yet; `PersonaAnalisis.calificacionClientes` is null until it exists.
- **Schema:** `contacts.legal_name`, `industry`, `archived_at`, `archived_by` and the index `(type, archived_at) where deleted_at is null`; `client_notes` (today's `contacts.notes` is copied as the first note, author null; `contacts.notes` itself is untouched); `staff_profiles.contract_type`; `staff_skills` (unique per person and folded label); `benefits` and `staff_benefits`; `performance_reviews`.
- **Capability:** `canManagePeople` (module `people`; Administrador and Dirección by default, grantable per puesto) for evaluaciones, prestaciones and personal data. Potenciales reuse `canManageProspects`.
- **Names:** types in `lib/types/clientes-v2.ts` and `lib/types/talentos-v2.ts`; zod in `lib/validation/{clientes,talentos}-v2.ts`; loaders in `lib/loaders/{clientes,talentos}-v2.ts`; page-data reads in `lib/actions/page-data/{clientes,talentos}-v2-actions.ts`; writes in `lib/actions/clientes-actions.ts` and `lib/actions/talentos-actions.ts`; `queryOptions` in `lib/query/options/{clientes,talentos}-v2.ts`; keys `qk.clientes.*` and the additions to `qk.personas.*`; UI stores `lib/stores/clientes-ui.ts` and `lib/stores/personas-ui.ts`; component entry points in `components/clientes/` and `components/talentos/`.

## Delivery model

Same as Proyectos v2: Phase 0 lands the schema, types, query keys, typed stubs and the flag (`CLIENTES_V2_ENABLED`, `PERSONAS_V2_ENABLED`); the other phases code against the stubs at the same time; the last issue of each area runs the browser pass on the dev site, measures the routes, turns the flag on and removes the replaced code.

## Milestones and issues

Labels `clientes-v2` and `talentos-v2`.

### Clientes v2 Phase 0: Contracts (milestone #111)
- #1267 [BE] Clientes v2 contracts: schema, types, query keys, typed stubs and flag

### Clientes v2 Phase 1: Clientes, potenciales y archivados (milestone #112)
- #1268 [FE] Clientes in the sidebar with its own /clientes route (D1)
- #1269 [BE] Clientes list data: sections, KPIs, filters and rows (D3)
- #1270 [FE] Clientes activos per slide 14: KPI tiles, filter bar, table and "Nuevo registro"
- #1271 [BE/FE] Potenciales: "Registro rápido" sheet, table and conversion to client (D2)
- #1272 [BE/FE] Archivar y restaurar clientes; Archivados section (D4)
- #1273 [FE/BE] Nuevo cliente and Editar cliente with razón social, giro and contacts (D5)

### Clientes v2 Phase 2: Ficha de cliente (milestone #113)
- #1274 [BE] Ficha de cliente data (D6, D7, D8)
- #1275 [FE] Ficha de cliente page /clientes/[id] with Resumen, Proyectos, Documentos, Contactos y Notas
- #1276 [BE/FE] Notas y seguimiento del cliente (D9)
- #1277 [TEST] Clientes v2 browser e2e on the dev site and performance check

### Talentos v2 Phase 0: Contracts (milestone #114)
- #1278 [BE] Talentos v2 contracts: schema, types, query keys, typed stubs and flag

### Talentos v2 Phase 1: Personas (milestone #115)
- #1279 [BE] Personas overview data: KPIs by área, activos and vacaciones, cards (D12)
- #1280 [FE] Personas overview per slide 11: área tiles, Activos ring, filter bar, cards and list (D10, D11)

### Talentos v2 Phase 2: Perfil del trabajador (milestone #116)
- #1281 [BE] Perfil data: datos generales with privacy, información laboral, vacaciones and próxima ausencia (D13, D18)
- #1282 [FE] Perfil del trabajador per slide 12: header, Vacaciones and Información laboral
- #1283 [BE/FE] Habilidades on the profile (D17)
- #1284 [BE/FE] Experiencia en proyectos en Cincel timeline
- #1285 [BE/FE] Análisis de Chavita on the profile (D14)
- #1286 [BE/FE] Bienestar Cincel: prestaciones catalog in Ajustes and per person (D15)
- #1287 [BE/FE] Evaluaciones de desempeño (D16)
- #1288 [TEST] Talentos v2 browser e2e on the dev site and performance check

## Shared

- Plain shadcn and theme tokens; colors come from the theme. One experience per page.
- Data through loader → page-data action → `queryOptions` → `prefetch` + `<Hydrate>` → `useSuspenseQuery`; writes through `useActionMutation`; UI state in Zustand with selectors; no `router.refresh`, effect fetches or polling.
- Spanish sentence case; dates with the app formatter, the workspace time zone and the year; es-MX numbers.
- axe clean in light and dark; 390 px with no horizontal page scroll.
- `check-data-patterns`, Vitest, typecheck and lint green; no route over its budget in `docs/perf/route-budgets.md`.

## Ficha de cliente data (#1274)

`loadClienteFicha` (`lib/loaders/clientes-v2.ts`) reads the client, its contactos, its projects (without prospects or cancelled ones) and the latest 3 notes with their total in four statements, plus one for the authors' photos; the Drive listing is cached 5 minutes. The rules live in `lib/clientes-v2/ficha.ts` and `lib/clientes-v2/documentos.ts`.

- **D3 estado:** "Activo" when a project is en curso or there is none; otherwise the state of the latest project (by start date) en pausa or terminado.
- **D6 cover:** the cover route of the latest project that has a cover; else initials.
- **D7 nivel de relación (0 to 100):** up to 50 points from proyectos realizados (5 or more is the maximum), up to 20 from proyectos en curso (2 or more), up to 30 from how recent the last project is (all of it while one is en curso, none after 24 months since its closing, end or start date). A client without projects is 0.
- **D8 documentos:** read-only files (no folders or shortcuts) of each project's "02 Cliente" folder through the service account, newest first, at most 100; `null` when Drive is not configured or every folder failed.
