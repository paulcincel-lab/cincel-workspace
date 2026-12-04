/**
 * Proyectos v2 contracts (#1197, plan `docs/phases/proyectos-v2-milestones.md`):
 * the shared names of Prospectos, En proceso, Terminados, the new Resumen and
 * Nuevo proyecto. Plain types and constants, client-safe; Phases 1 to 6 are
 * coded against these while the stubs return empty defaults.
 */

// ── Sections (P1) ───────────────────────────────────────────────────────────

/** The section tabs above the project list: a project's whole life. */
export type ProjectSection = "prospectos" | "en_proceso" | "terminados";

export const PROJECT_SECTIONS: readonly ProjectSection[] = ["prospectos", "en_proceso", "terminados"];

export const PROJECT_SECTION_LABEL: Record<ProjectSection, string> = {
  prospectos: "Prospectos",
  en_proceso: "En proceso",
  terminados: "Terminados",
};

/**
 * The count of each tab (`qk.proyectos.counts()`, one `count(*) filter`
 * statement). `prospectos` is 0 for a viewer without `canManageProspects` (the
 * tab is hidden then). `en_pausa` counts `pausado` projects, which stay inside
 * "En proceso" as a filter; `total` is every live project that is not a
 * prospect nor cancelled (en proceso + en pausa + terminados).
 */
export type SectionCounts = Record<ProjectSection, number> & { en_pausa: number; total: number };

/**
 * The portfolio trend card (`qk.proyectos.trend()`, one statement): the
 * average progress of the active projects at each of the last 6 month-ends
 * (the current month ends today), from `project_progress_snapshots`. `total`
 * is the latest average in percent and `changePct` its change against the
 * previous point in percentage points; both null without snapshots.
 */
export type PortfolioTrend = {
  unit: "pct";
  total: number | null;
  /** Percentage points against the previous month-end; null when there is none. */
  changePct: number | null;
  /** One average per month-end, oldest first; months without snapshots are left out. */
  points: Array<{ on: string; value: number }>;
  from: string | null;
  to: string | null;
};

// ── Prospectos (P2, P3, P13) ────────────────────────────────────────────────

export type ProspectStage = "en_revision" | "propuesta_enviada" | "seguimiento";

export const PROSPECT_STAGES: readonly ProspectStage[] = ["en_revision", "propuesta_enviada", "seguimiento"];

export const PROSPECT_STAGE_LABEL: Record<ProspectStage, string> = {
  en_revision: "En revisión",
  propuesta_enviada: "Propuesta enviada",
  seguimiento: "Seguimiento",
};

export type ProjectKind = "residencial" | "comercial" | "oficinas" | "otro";

export const PROJECT_KINDS: readonly ProjectKind[] = ["residencial", "comercial", "oficinas", "otro"];

export const PROJECT_KIND_LABEL: Record<ProjectKind, string> = {
  residencial: "Residencial",
  comercial: "Comercial",
  oficinas: "Oficinas",
  otro: "Otro",
};

export type ProjectScope = "diseno" | "construccion" | "diseno_construccion" | "decoracion";

export const PROJECT_SCOPES: readonly ProjectScope[] = ["diseno", "construccion", "diseno_construccion", "decoracion"];

export const PROJECT_SCOPE_LABEL: Record<ProjectScope, string> = {
  diseno: "Diseño",
  construccion: "Construcción",
  diseno_construccion: "Diseño y construcción",
  decoracion: "Decoración",
};

/** Longest `next_step_note` and `description` (database checks). */
export const NEXT_STEP_NOTE_MAX = 140;
export const PROJECT_DESCRIPTION_MAX = 500;

/** One row of the Prospectos table: a `projects` row with status `prospecto`. */
export type ProspectRow = {
  id: string;
  name: string;
  stage: ProspectStage;
  /** `estimated_value_mxn`; null when not set. Visible with `canManageProspects`. */
  estimatedValueMxn: number | null;
  /** ISO date of the next step. */
  nextStepOn: string | null;
  nextStepNote: string | null;
  projectKind: ProjectKind | null;
  scope: ProjectScope | null;
  clientId: string | null;
  clientName: string | null;
  /** The cover route URL (`/api/proyectos/[id]/cover`); null shows the initials. */
  coverUrl: string | null;
  managerId: string | null;
  managerName: string | null;
  /** When the latest `history_events` row of the prospect happened (ISO), and its short text. */
  lastActivityAt: string | null;
  lastActivityText: string | null;
  createdAt: string;
  updatedAt: string;
};

/** The quick-add row and the inline edits: every field but the name is optional. */
export type ProspectDraft = {
  name: string;
  stage?: ProspectStage;
  estimatedValueMxn?: number | null;
  nextStepOn?: string | null;
  nextStepNote?: string | null;
  projectKind?: ProjectKind | null;
  scope?: ProjectScope | null;
  clientId?: string | null;
  managerId?: string | null;
};

/** The KPI tiles of the Prospectos section. */
export type ProspectKpis = {
  count: number;
  /** Sum of `estimated_value_mxn`: the potential value. */
  potentialValueMxn: number;
  byStage: Record<ProspectStage, number>;
  /** Prospects whose next step is today or earlier. */
  followUpsDue: number;
  /** Potential value at the end of each of the last 4 weeks, oldest first (the sparkline). */
  weeklyValueMxn: number[];
};

/** Filters of the Prospectos list (part of `qk.proyectos.prospectos(f)`). */
export type ProspectosFilters = {
  q: string;
  /** Estado. */
  stage: ProspectStage | null;
  /** Responsable (staff id); absent or null shows every responsable. */
  responsable?: string | null;
};

export type ProspectosPageData = {
  rows: ProspectRow[];
  kpis: ProspectKpis;
};

// ── Terminados (P5) ─────────────────────────────────────────────────────────

/** Filters of the Terminados list (part of `qk.proyectos.terminados(f)`). */
export type TerminadosFilters = {
  q: string;
  responsable: string | null;
  /** "Incluir cancelados": `cancelado` rows appear next to the `completado` ones. */
  incluirCancelados: boolean;
  /** Cursor paging: `nextCursor` of the previous page; absent or null for the first page. */
  cursor?: string | null;
};

export type TerminadoRow = {
  id: string;
  name: string;
  status: "completado" | "cancelado";
  /** When it was closed; falls back to the last update when no closing date is stored. */
  closedAt: string | null;
  /** Delivery date (the project's end date, YYYY-MM-DD); null when not set. */
  endDate: string | null;
  /** Progress at the time of the query (a closed project no longer moves), 0 to 100. */
  finalProgress: number;
  /** The cover route URL (`/api/proyectos/[id]/cover`); null shows the initials. */
  coverUrl: string | null;
  managerId: string | null;
  managerName: string | null;
  clientName: string | null;
  projectKind: ProjectKind | null;
  /** Progress when the project closed, 0 to 100; null when it never had tasks. */
  finalProgressPct: number | null;
  /** Closed on or before its end date; null with no end date or for a cancelled project. */
  deliveredOnTime: boolean | null;
};

/** The KPI row of Terminados: counts over every completed project, not only the loaded page. */
export type TerminadosKpis = {
  total: number;
  thisYear: number;
  onTime: number;
  late: number;
};

/** Rows per Terminados page. */
export const TERMINADOS_PAGE_SIZE = 50;

export type TerminadosPageData = {
  rows: TerminadoRow[];
  kpis: TerminadosKpis;
  /** Cursor of the next page; null on the last one. */
  nextCursor: string | null;
};

// ── Resumen del proyecto (P6, P7, P10, P11) ────────────────────────────────

/** "Información general": the key facts card of the Resumen and the Ficha fields. */
export type ProjectInfo = {
  projectKind: ProjectKind | null;
  /** The free-text type, kept for the "Otro" detail. */
  projectType: string | null;
  surfaceM2: number | null;
  scope: ProjectScope | null;
  description: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressState: string | null;
  startDate: string | null;
  endDate: string | null;
  managerName: string | null;
};

/** The Cliente card: the company block plus the contact rows. Admin only. */
export type ProjectClientCard = {
  clientId: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
};

/** One Fotos de obra photo. `url` goes through the cached cover route, never a Drive id. */
export type ObraPhoto = {
  /** The Drive file id (an input of "Usar como portada"; never rendered as a URL). */
  driveFileId: string;
  name: string;
  url: string;
  takenAt: string | null;
  isCover: boolean;
};

export type ProyectoFotosData = {
  photos: ObraPhoto[];
  /** The `cover_drive_file_id` of the project, if any. */
  coverDriveFileId: string | null;
};

/** One line of Actividad reciente (P11): the project's events, its tasks' changes and Drive uploads. */
export type ActivityEntry = {
  id: string;
  at: string;
  actorName: string | null;
  text: string;
  kind: "proyecto" | "tarea" | "archivo";
  href: string | null;
};

/** The team load badge (P10): Baja under 60 %, Media 60 to 90 %, Alta over 90 %. */
export type TeamLoadLevel = "baja" | "media" | "alta";

export const TEAM_LOAD_LEVEL_LABEL: Record<TeamLoadLevel, string> = {
  baja: "Baja",
  media: "Media",
  alta: "Alta",
};

// ── Nuevo proyecto (P8) ─────────────────────────────────────────────────────

/** The page-scoped draft of the 4-step wizard. */
export type NewProjectDraft = {
  // Step 1: Información general
  name: string;
  clientId: string | null;
  projectKind: ProjectKind | null;
  projectType: string;
  surfaceM2: number | null;
  scope: ProjectScope | null;
  description: string;
  addressStreet: string;
  addressCity: string;
  addressState: string;
  startDate: string | null;
  endDate: string | null;
  /** Drive id of the uploaded cover image, once it is in the project's folder. */
  coverDriveFileId: string | null;
  // Step 2: Alcance y etapas
  flowId: string | null;
  initialWorkflowId: string | null;
  initialPhaseIds: string[];
  // Step 3: Equipo
  managerId: string | null;
  coordinatorId: string | null;
  supportIds: string[];
  /** Step 1 "crear cliente": a new client with only a name (admin only); used when `clientId` is null. */
  newClientName?: string | null;
  /** "Quién trajo el proyecto": the staff member who brought the project in (admin only). */
  originStaffId?: string | null;
  /** The prospect this draft promotes ("Completar datos"); the create promotes it in place. */
  prospectId?: string | null;
};

/** The empty draft a new wizard starts from. */
export const EMPTY_NEW_PROJECT_DRAFT: NewProjectDraft = {
  name: "",
  clientId: null,
  projectKind: null,
  projectType: "",
  surfaceM2: null,
  scope: null,
  description: "",
  addressStreet: "",
  addressCity: "",
  addressState: "",
  startDate: null,
  endDate: null,
  coverDriveFileId: null,
  flowId: null,
  initialWorkflowId: null,
  initialPhaseIds: [],
  managerId: null,
  coordinatorId: null,
  supportIds: [],
  newClientName: null,
  originStaffId: null,
  prospectId: null,
};

// ── Writes ─────────────────────────────────────────────────────────────────

/** What `setProjectStatusAction` can do (P5): pausar, reanudar, terminar and reabrir. */
export type ProjectStatusChange = "pausar" | "reanudar" | "terminar" | "reabrir";

export const PROJECT_STATUS_CHANGES: readonly ProjectStatusChange[] = ["pausar", "reanudar", "terminar", "reabrir"];
