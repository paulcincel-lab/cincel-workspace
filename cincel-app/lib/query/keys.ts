/**
 * The TanStack Query key factory (Query Migration plan §4.2). Frozen in
 * Phase 1a: a later phase only adds keys inside its own domain section, and
 * renames go through a 1a follow-up. `tests/unit/query/keys.test.ts`
 * snapshots every shape so a change shows up in review.
 *
 * Rules:
 * - `tareas.page(q)` never carries `cursor` or `limit`; the cursor is the
 *   `useInfiniteQuery` page param.
 * - `estilo` is part of `tareas.page(q)` only (it picks what the bundle seeds); no other key carries it.
 * - Ajustes keys are always `qk.ajustes.page('<seg>', input?)`.
 *
 * Client-safe: type-only imports.
 */
import type { AjustesAdminSegment } from "@/lib/auth/ajustes-segments";
import type { PersonasContactsTab } from "@/lib/personas/contacts";
import type { MeTasksListFilters, MyTasksSummaryInput } from "@/lib/my-space/my-tasks-summary";
import type { ImportDataEntity } from "@/lib/repositories/import-repository";
import type { TareasMostrar } from "@/lib/tareas/query";
import type { TaskSortColumn, TaskSortDir } from "@/lib/tareas/sort";
import type { CalView, CalendarioFilters } from "@/lib/types/calendario";
import type { TaskStatus } from "@/lib/types/core";
import type { TicketFilters } from "@/lib/types/soporte";
import type { MeteringPeriod, UsageGroupBy } from "@/lib/metering/types";
import type { ArchivadosFilters, ClientesFilters, PotencialesFilters } from "@/lib/types/clientes-v2";
import type { ProspectosFilters, TerminadosFilters } from "@/lib/types/proyectos-v2";
import type { PersonasOverviewFilters } from "@/lib/types/talentos-v2";
import type { LocationReportFilters } from "@/lib/types/work-location";
import type { PresentationStyle } from "@/lib/types/redesign";

/** The filters every Tareas view shares (the URL filters). */
export type TareasListFilters = {
  etapa: string | null;
  proyecto: string | null;
  /** "yo", "todos", a staff id, or "sin" (no Responsable, the project Tareas tab). */
  responsable: "yo" | "sin" | string | null;
  estado: TaskStatus | null;
  q: string | null;
  /** Left out for "todas", so the keys of the other filters stay as they were. */
  mostrar?: TareasMostrar;
  /** "Incluir apoyo" off (#1038): a responsable matches the Responsable only. Left out when on. */
  apoyo?: false;
  /**
   * Proyecto multi-select (#1045): sorted project ids, left out when none.
   * `proyecto` stays the single-project scope (project Tareas tab, etapa
   * groups); with both, a task matches when it is in both.
   */
  proyectos?: string[];
  /**
   * `tareas.list` only: the sort column (#1044); "retraso" is the Analítico
   * etapa groups' default (overdue first). Left out for the board order
   * (etapa, fase, manual order, due date).
   */
  orderBy?: TaskSortColumn;
  /** `tareas.list` only (#1044): left out for "asc", so the default keys stay as they were. */
  orderDir?: TaskSortDir;
  /**
   * Subtasks as rows of their own (#1047). Left out for the default: lists
   * return top-level tasks only, each with its subtask counts.
   */
  topLevelOnly?: false;
  /** Admin tasks too, for an administrator (the project Tareas tab, #1051). Left out otherwise. */
  incluirAdmin?: true;
};

/** `TareasPageInput` (plan §4.3) without `cursor` and `limit`: the input part of `qk.tareas.page`. */
export type TareasPageKeyInput = TareasListFilters & {
  /** The resolved presentation style: it picks what the bundle seeds (Visual: the board). */
  estilo: PresentationStyle;
};

/** Every Ajustes segment: the personal ones and the organization ones. */
export type AjustesSegment = "apariencia" | "integraciones" | "notificaciones" | "perfil" | AjustesAdminSegment;

export const qk = {
  shell: {
    /** Prefix of every shell query (badges, projects, menu visibility). */
    all: () => ["shell"] as const,
    /** The organization menu visibility (Ajustes › Menú). */
    navVisibility: () => ["shell", "nav-visibility"] as const,
    badges: () => ["shell", "badges"] as const,
    /** The sidebar "Proyectos" submenu: every project the viewer can see (id, name, status, etapa color). */
    projects: () => ["shell", "projects"] as const,
  },
  org: { general: () => ["org", "general"] as const },
  me: {
    today: () => ["me", "today"] as const,
    /** One week of my hours; the no-arg form is the prefix of every week (the clock writes invalidate it). */
    weekHours: (weekStart?: string) =>
      weekStart ? (["me", "week-hours", weekStart] as const) : (["me", "week-hours"] as const),
    /** The prefix of every Mi espacio task key: a task write invalidates it (summary and lists). */
    tasks: () => ["me", "tasks"] as const,
    /** Mi espacio's task counts for the Analítico filters (#1051), from one grouped SQL read. */
    tasksSummary: (input: MyTasksSummaryInput) => ["me", "tasks", "summary", input] as const,
    /** One Mi espacio task list (#1051): an Analítico group, a board column or an Esencial card, 30 a page. */
    tasksList: (f: MeTasksListFilters) => ["me", "tasks", "list", f] as const,
    preferences: () => ["me", "preferences"] as const,
    /** "Abrir tareas" (#1301): the viewer's mode, own choice and the org default. */
    taskOpenMode: () => ["me", "task-open-mode"] as const,
    profile: () => ["me", "profile"] as const,
    notifications: (f: { unreadOnly?: boolean; kinds?: string[] }) => ["me", "notifications", f] as const,
    /** Unread and total per kind (Mi espacio Analítico); not under the `me.notifications` prefix. */
    notificationsSummary: () => ["me", "notifications-summary"] as const,
    /** The latest Bandeja rows of the desktop top bar bell (#1205); not under the `me.notifications` prefix. */
    notificationsLatest: () => ["me", "notifications-latest"] as const,
    gmail: {
      all: ["me", "gmail"] as const,
      status: () => ["me", "gmail", "status"] as const,
      threads: (q = "") => ["me", "gmail", "threads", { q }] as const,
      thread: (id: string) => ["me", "gmail", "thread", id] as const,
    },
    reminders: (range: "today-tomorrow") => ["me", "reminders", range] as const,
    /** The reminder dialog's natural-language parse of one text. */
    reminderParse: (text: string) => ["me", "reminder-parse", text] as const,
    checklists: () => ["me", "checklists"] as const,
    notes: () => ["me", "notes"] as const,
    vacations: () => ["me", "vacations"] as const,
    notificationPrefs: () => ["me", "notification-prefs"] as const,
  },
  inicio: () => ["inicio"] as const,
  tareas: {
    all: ["tareas"] as const,
    page: (q: TareasPageKeyInput) => ["tareas", "page", q] as const,
    list: (f: TareasListFilters) => ["tareas", "list", f] as const,
    facets: (f: TareasListFilters) => ["tareas", "facets", f] as const,
    /** Analítico counts per project and etapa (one grouping-sets query). */
    summary: (f: TareasListFilters) => ["tareas", "summary", f] as const,
    board: (f: TareasListFilters, columnId?: string) =>
      (columnId ? ["tareas", "board", f, columnId] : ["tareas", "board", f]) as readonly unknown[],
    /** Visual summary: the KPI 7-day series and deltas, people at work and the tasks due per day this week. */
    trend: (f: TareasListFilters) => ["tareas", "trend", f] as const,
    /** Esencial: the cards per project (counts and open rows, cap 200); `f` comes resolved (null responsable = everyone). */
    byProject: (f: TareasListFilters) => ["tareas", "by-project", f] as const,
    startSlot: (etapaId: string | null) => ["tareas", "start-slot", etapaId] as const,
    startPreview: (projectId: string, workflowId: string) => ["tareas", "start-preview", projectId, workflowId] as const,
  },
  tasks: {
    detail: (id: string) => ["tasks", id] as const,
    subtasks: (id: string) => ["tasks", id, "subtasks"] as const,
    /** A parent's subtasks as full table rows (`getTaskChildren`, #1047/#1048); under `detail(id)`. */
    children: (id: string) => ["tasks", id, "children"] as const,
    dependencies: (id: string) => ["tasks", id, "dependencies"] as const,
    options: (projectId: string, q: string) => ["tasks", "options", projectId, q] as const,
  },
  importData: (entity: ImportDataEntity, id: string) => ["import-data", entity, id] as const,
  proyectos: {
    all: ["proyectos"] as const,
    list: () => ["proyectos", "list"] as const,
    /** Admin "Proyectos eliminados" (#1050): projects deleted in the last 30 days. */
    deleted: () => ["proyectos", "deleted"] as const,
    /** The create dialog's "Etapa inicial" options (#1034). */
    createStart: () => ["proyectos", "create-start"] as const,
    /** Proyectos v2: the count of each section tab (Prospectos, En proceso, Terminados). */
    counts: () => ["proyectos", "counts"] as const,
    /** Proyectos v2: the portfolio trend card (admin data). */
    trend: () => ["proyectos", "trend"] as const,
    /** Proyectos v2: the Terminados list for `f`. */
    terminados: (f: TerminadosFilters) => ["proyectos", "terminados", f] as const,
    /** Proyectos v2: the Prospectos list and KPIs for `f` (needs `canManageProspects`). */
    prospectos: (f: ProspectosFilters) => ["proyectos", "prospectos", f] as const,
    /** Proyectos v2: the Fotos de obra of a project, under `detail(id)`. */
    fotos: (id: string) => ["proyectos", id, "fotos"] as const,
    detail: (id: string) => ["proyectos", id] as const,
    shell: (id: string) => ["proyectos", id, "shell"] as const,
    resumen: (id: string) => ["proyectos", id, "resumen"] as const,
    tab: (id: string, tab: "tareas" | "ficha" | "clientes") => ["proyectos", id, tab] as const,
    /**
     * The Resumen's task numbers (#1051): KPIs, etapas and fases, team load,
     * "Lo que sigue". Under `tab(id, "tareas")`, so every task invalidation
     * of the project refreshes it.
     */
    resumenSummary: (id: string) => ["proyectos", id, "tareas", "resumen-summary"] as const,
    archivos: (id: string, folder: string | null) => ["proyectos", id, "archivos", folder ?? "root"] as const,
    cronograma: (id: string) => ["proyectos", id, "cronograma"] as const,
    history: (id: string) => ["proyectos", id, "history"] as const,
    clientesActivity: (id: string) => ["proyectos", id, "clientes", "activity"] as const,
    /** The ficha's "Reacomodar importación" state (5b), under `detail(id)`. */
    remap: (id: string) => ["proyectos", id, "remap"] as const,
    /** The delete dialog's counts (#1050): tasks and open tasks of the project. */
    deletePreview: (id: string) => ["proyectos", id, "delete-preview"] as const,
    /** Resumen Analítico quick-add hint: who could take a task instead of `staffId` in `phaseId`. */
    assigneeSuggestion: (id: string, phaseId: string, staffId: string) =>
      ["proyectos", id, "assignee-suggestion", phaseId, staffId] as const,
  },
  personas: {
    equipo: () => ["personas", "equipo"] as const,
    counts: () => ["personas", "counts"] as const,
    contacts: (tab: PersonasContactsTab, tipo: string | null) => ["personas", "contacts", tab, tipo] as const,
    detail: (staffId: string) => ["personas", "detail", staffId] as const,
    /** The puestos catalog the collaborator editor reads when it opens. */
    positions: () => ["personas", "positions"] as const,
    /** Talentos v2: the overview (KPIs by área, Activos and the cards) for `f`. */
    overview: (f: PersonasOverviewFilters) => ["personas", "overview", f] as const,
    /** Talentos v2: the worker profile (datos generales, laboral, vacaciones). */
    perfil: (id: string) => ["personas", "perfil", id] as const,
    /** Talentos v2: the habilidades of a person and the team's suggestions. */
    skills: (id: string) => ["personas", "perfil", id, "skills"] as const,
    /** Talentos v2: the projects a person was on. */
    experiencia: (id: string) => ["personas", "perfil", id, "experiencia"] as const,
    /** Talentos v2: Análisis de Chavita. */
    analisis: (id: string) => ["personas", "perfil", id, "analisis"] as const,
    /** Talentos v2: the prestaciones of a person (Bienestar Cincel). */
    bienestar: (id: string) => ["personas", "perfil", id, "bienestar"] as const,
    /** Talentos v2: the prestaciones catalog of Ajustes › Prestaciones. */
    beneficios: () => ["personas", "beneficios"] as const,
    /** Talentos v2: the evaluaciones de desempeño of a person. */
    reviews: (id: string) => ["personas", "perfil", id, "reviews"] as const,
  },
  contacts: {
    detail: (id: string) => ["contacts", id] as const,
    history: (id: string) => ["contacts", id, "history"] as const,
  },
  /** Clientes v2 (#1267): the `/clientes` area. Archived clients are in `archivados` only. */
  clientes: {
    all: ["clientes"] as const,
    /** Clientes activos: counts, KPIs, filter options and rows for `f`. */
    list: (f: ClientesFilters) => ["clientes", "list", f] as const,
    /** Potenciales: KPIs and rows (needs `canManageProspects`). */
    potenciales: (f: PotencialesFilters) => ["clientes", "potenciales", f] as const,
    archivados: (f: ArchivadosFilters) => ["clientes", "archivados", f] as const,
    /** The archive confirmation: projects en curso of a client. */
    archivePreview: (id: string) => ["clientes", "archive-preview", id] as const,
    /** The client page. */
    ficha: (id: string) => ["clientes", "ficha", id] as const,
    /** Every note of a client. */
    notas: (id: string) => ["clientes", "ficha", id, "notas"] as const,
  },
  biblioteca: { links: (section: string | null) => ["biblioteca", "links", section] as const },
  vacations: {
    absences: (month: string) => ["vacations", "absences", month] as const,
    pending: () => ["vacations", "pending"] as const,
    settings: () => ["vacations", "settings"] as const,
    // Vacaciones robustas (#1192).
    /** The absence types catalog (Ajustes and the request form). */
    types: () => ["vacations", "types"] as const,
    /** Holidays of a calendar year. */
    holidays: (year: number) => ["vacations", "holidays", year] as const,
    /** `app_settings('vacation_policy')`. */
    policy: () => ["vacations", "policy"] as const,
    /** A person's ledger-based balance ("Mi tiempo libre" cards). */
    balance: (staffId: string) => ["vacations", "balance", staffId] as const,
    /** A person's ledger rows. */
    ledger: (staffId: string) => ["vacations", "ledger", staffId] as const,
    /** Tiempo libre del equipo: the calendar of a month and the approvers' queue. */
    team: (month: string) => ["vacations", "team", month] as const,
  },
  /** Consumo (#1187, #1190, #1191): admin screens and Mi consumo. */
  consumo: {
    all: ["consumo"] as const,
    billing: (period: MeteringPeriod) => ["consumo", "billing", period] as const,
    invoices: () => ["consumo", "invoices"] as const,
    usage: (i: MeteringPeriod & { groupBy: UsageGroupBy[] }) => ["consumo", "usage", i] as const,
    /** The visibility policy plus the per-person overrides (Ajustes › Consumo). */
    visibility: () => ["consumo", "visibility"] as const,
    limits: () => ["consumo", "limits"] as const,
    /** The signed-in person's own usage (Mi consumo): never takes a staff id. */
    mine: (period: MeteringPeriod) => ["consumo", "mine", period] as const,
  },
  /** Ubicación de la jornada (#1193). */
  horario: {
    all: ["horario"] as const,
    /** The segments of the signed-in person's jornada of a day. */
    segments: (date: string) => ["horario", "segments", date] as const,
    /** Every day's segments (prefix of `segments`), for the clock writes. */
    segmentsAll: () => ["horario", "segments"] as const,
    /** The "Ubicaciones" report. */
    locationReport: (f: LocationReportFilters) => ["horario", "location-report", f] as const,
    /** The people and puestos the report's filters offer. */
    locationOptions: () => ["horario", "location-options"] as const,
    /** The segment timeline of a person-day (the report's detail drawer). */
    personDay: (staffId: string, date: string) => ["horario", "person-day", staffId, date] as const,
    /** The places and policy of the location picker (sidebar, login, Mi espacio). */
    picker: () => ["horario", "picker"] as const,
    sites: () => ["horario", "sites"] as const,
    /** `app_settings('work_location')`. */
    policy: () => ["horario", "policy"] as const,
    defaults: () => ["horario", "defaults"] as const,
  },
  asistente: {
    threads: () => ["asistente", "threads"] as const,
    thread: (id: string) => ["asistente", "thread", id] as const,
    context: (c: { projectId?: string; taskId?: string; personId?: string }) => ["asistente", "context", c] as const,
  },
  ajustes: { page: (seg: AjustesSegment, input?: object) => ["ajustes", seg, input ?? {}] as const },
  monday: {
    run: (id: string) => ["monday", "run", id] as const,
    history: () => ["monday", "history"] as const,
    choices: () => ["monday", "choices"] as const,
    /** Run-scoped reads of the import wizard. */
    source: (runId: string) => ["monday", "source", runId] as const,
    options: (runId: string) => ["monday", "options", runId] as const,
    imported: (runId: string) => ["monday", "imported", runId] as const,
    rollbackCheck: (runId: string) => ["monday", "rollback-check", runId] as const,
    positionSuggestion: (runId: string, mondayUserId: string) =>
      ["monday", "position-suggestion", runId, mondayUserId] as const,
  },
  google: {
    driveStatus: () => ["google", "drive-status"] as const,
    /** One Drive browser listing: a folder (null = the server's root) or a search. */
    driveList: (folderId: string | null, q: string) => ["google", "drive-list", folderId, q] as const,
  },
  catalog: {
    etapas: () => ["catalog", "etapas"] as const,
    workflows: () => ["catalog", "workflows"] as const,
    taskStatuses: () => ["catalog", "task-statuses"] as const,
    staff: () => ["catalog", "staff"] as const,
    assignableStaff: (workflowId: string | null) => ["catalog", "assignable-staff", workflowId] as const,
    projectOptions: () => ["catalog", "project-options"] as const,
    projectSpaces: (pid: string) => ["catalog", "spaces", pid] as const,
    contacts: (type?: string) => ["catalog", "contacts", type ?? null] as const,
  },
  search: (q: string, types?: string[]) => ["search", q, types ?? null] as const,
  /** Calendario (FE §9.1). Filters are normalised (`normalizeCalendarioFilters`) before they enter a key. */
  calendario: {
    all: ["calendario"] as const,
    range: (i: { view: CalView; from: string; to: string; filters: CalendarioFilters }) => ["calendario", "range", i] as const,
    list: (i: { from: string; to: string; filters: CalendarioFilters; orderDir: "asc" | "desc" }) =>
      ["calendario", "list", i] as const,
    day: (date: string) => ["calendario", "day", date] as const,
    week: (from: string) => ["calendario", "week", from] as const,
    load: (i: { from: string; to: string; staffIds: string[] }) => ["calendario", "load", i] as const,
    meeting: (id: string) => ["calendario", "meeting", id] as const,
    prep: (id: string) => ["calendario", "meeting", id, "prep"] as const,
    minutes: (id: string) => ["calendario", "meeting", id, "minutes"] as const,
    planWeek: (i: { weekStart: string; staffIds: string[] }) => ["calendario", "plan-week", i] as const,
    assistantHints: () => ["calendario", "assistant-hints"] as const,
    proposals: () => ["calendario", "proposals"] as const,
    proposal: (id: string) => ["calendario", "proposals", id] as const,
    workday: () => ["calendario", "workday"] as const,
    dayRange: () => ["calendario", "day-range"] as const,
  },
  /** Soporte: the user's own solicitudes. `mine(filters)` never carries the cursor (the page param). */
  soporte: {
    all: ["soporte"] as const,
    mine: (filters: TicketFilters) => ["soporte", "mine", filters] as const,
    ticket: (id: string) => ["soporte", "ticket", id] as const,
  },
  /** Mejoras (admin): every solicitud and the counts for the nav badge. */
  mejoras: {
    all: ["mejoras"] as const,
    list: (filters: TicketFilters) => ["mejoras", "list", filters] as const,
    counts: () => ["mejoras", "counts"] as const,
  },
  portal: {
    projects: () => ["portal", "projects"] as const,
    project: (id: string, tab: string) => ["portal", "project", id, tab] as const,
    files: (id: string, folder: string | null) => ["portal", "files", id, folder] as const,
    uploads: (id: string) => ["portal", "uploads", id] as const,
  },
} as const;

/** staleTime defaults per key family (plan §4.2). Queries pass these; the client default is 30 s. */
export const STALE = {
  catalog: 5 * 60_000,
  orgGeneral: 5 * 60_000,
  screen: 30_000,
  meToday: 60_000,
  shellBadges: 30_000,
  shellProjects: 30_000,
  meNotifications: 30_000,
  meProfile: 5 * 60_000,
  meNotes: 5 * 60_000,
  asistenteThread: Infinity,
  ajustes: 5 * 60_000,
  ajustesGoogleHealth: 30_000,
  mondayRun: 0,
  search: 30_000,
  portal: 60_000,
} as const;
