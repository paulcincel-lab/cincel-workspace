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
 * The count of each tab (`qk.proyectos.counts()`). `prospectos` is 0 for a
 * viewer without `canManageProspects` (the tab is hidden then).
 */
export type SectionCounts = Record<ProjectSection, number>;

/**
 * The portfolio trend card (`qk.proyectos.trend()`): the sum of the visible
 * projects' value over time, as a sparkline with a change against the
 * previous period. Admin data: `total` and `points` are empty for a viewer
 * without `canSeeAdminData`.
 */
export type PortfolioTrend = {
  unit: "MXN";
  total: number | null;
  /** Percent change against the previous period; null when there is none. */
  changePct: number | null;
  /** One value per day or week, oldest first. */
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
  clientName: string | null;
  managerId: string | null;
  managerName: string | null;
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
};

/** Filters of the Prospectos list (part of `qk.proyectos.prospectos(f)`). */
export type ProspectosFilters = {
  q: string;
  stage: ProspectStage | null;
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
};

export type TerminadoRow = {
  id: string;
  name: string;
  status: "completado" | "cancelado";
  closedAt: string | null;
  /** The cover route URL (`/api/proyectos/[id]/cover`); null shows the initials. */
  coverUrl: string | null;
  managerId: string | null;
  managerName: string | null;
  clientName: string | null;
  projectKind: ProjectKind | null;
};

export type TerminadosPageData = {
  rows: TerminadoRow[];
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
};

// ── Writes ─────────────────────────────────────────────────────────────────

/** What `setProjectStatusAction` can do (P5): pausar, reanudar, terminar and reabrir. */
export type ProjectStatusChange = "pausar" | "reanudar" | "terminar" | "reabrir";

export const PROJECT_STATUS_CHANGES: readonly ProjectStatusChange[] = ["pausar", "reanudar", "terminar", "reabrir"];
