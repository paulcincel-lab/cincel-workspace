/**
 * Shared DTOs for the core model. Ids are uuids; enum values are the ASCII
 * codes stored in the database — display labels live in the UI.
 */

import type { EtapaColorSlot } from "@/lib/etapas/etapa-color";

// ── Enums ───────────────────────────────────────────────────────────────────
export type ContactType = "cliente" | "socio" | "proveedor";
export type ContactKind = "empresa" | "particular";
export type ProviderSubtype = "contratista" | "colaborador" | "tienda";
export type ProviderStatus = "activo" | "inactivo" | "pausado" | "prospecto" | "lista_negra";
export type StaffKind = "empleado" | "freelance" | "servicio_social";
/** `prospecto` (Proyectos v2, plan P2): a prospect is not a project in process; lists keep excluding it. */
export type ProjectStatus = "activo" | "pausado" | "completado" | "cancelado" | "prospecto";
/** `admin`: admin-only task, no etapa / fase / espacio, administrators only (project flow). */
export type TaskKind = "workflow" | "usuario" | "admin";
/** When an etapa starts by itself (BE §3.2). The UI shows it as one switch: `manual` = off. */
export type WorkflowAutoStart = "on_create" | "on_ready" | "manual";
export type TaskStatus = "pendiente" | "en_proceso" | "completado" | "bloqueado";
export type TaskPriority = "alta" | "media" | "baja";
export type HistoryEntity =
  | "task"
  | "project"
  | "contact"
  | "resource_link"
  | "staff"
  | "area"
  | "workflow"
  // Redesign (BE §3.2): owner-only entities the assistant may act on.
  | "note"
  | "reminder"
  | "time_entry"
  | "vacation_request"
  // Calendario (BE §3.1): meetings keep their own history.
  | "calendar_event";
export type HistoryEventKind = "comentario" | "cambio";
export type ContactTagKind = "categoria" | "habilidad";

// ── People inside ───────────────────────────────────────────────────────────
export type Staff = {
  id: string;
  kind: StaffKind;
  name: string;
  lastName: string | null;
  phone: string | null;
  email: string | null;
  role: string | null;
  capacity: number;
  availability: string | null;
  /** Hire date (YYYY-MM-DD) set by an admin; null = not set. */
  hireDate: string | null;
  /** Direct lead (`staff.leader_id`), for the approver `lider_directo`. */
  leaderId?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  /** Role and áreas come from Google Workspace (`google_sub` set); Equipo shows them read-only. */
  googleManaged: boolean;
  /** Last Google sign-in (ISO). */
  lastLoginAt: string | null;
  /** Set when the access re-check revoked access (ISO); cleared by the next allowed sign-in. */
  accessRevokedAt: string | null;
  accessRevokedReason: string | null;
  /** Project flow (FE §7.1): the person's puestos and the candidate fases they suggest. */
  positions: PositionRef[];
  candidatePhases: Array<WorkflowPhaseRef & { workflowName: string }>;
};

/** A collaborator's emergency contact, for quick access in Equipo (#451). */
export type EmergencyContact = { name: string | null; relation: string | null; phone: string | null; address: string | null };

export type StaffProfile = {
  personalEmail: string | null;
  homePhone: string | null;
  nationality: string | null;
  address: string | null;
  maritalStatus: string | null;
  birthDate: string | null;
  curp: string | null;
  rfc: string | null;
  emergencyContactName: string | null;
  emergencyContactRelation: string | null;
  emergencyContactPhone: string | null;
  emergencyContactAddress: string | null;
  /** Edited by the person in Ajustes › Perfil (redesign FE §3.8); a profile save that omits it leaves it untouched. */
  emailSignature?: string | null;
};

export type StaffAccess = {
  hasPassword: boolean;
  enabled: boolean;
  mustChangePassword: boolean;
  passwordUpdatedAt: string | null;
  lastLoginAt: string | null;
};

export type StaffDetail = Staff & {
  profile: StaffProfile | null;
  positions: PositionRef[];
  access: StaffAccess | null;
};

export type StaffInput = {
  kind?: StaffKind;
  name: string;
  lastName?: string | null;
  phone?: string | null;
  email?: string | null;
  role?: string | null;
  capacity?: number;
  availability?: string | null;
  hireDate?: string | null;
  active?: boolean;
};

// ── Puestos (project flow, FE §7.1) ─────────────────────────────────────────
export type PositionRef = { id: string; name: string };
export type Position = PositionRef & {
  sortOrder: number;
  active: boolean;
  /** Candidate fases, in etapa then catalog order. Suggestions only. */
  phases: Array<WorkflowPhaseRef & { workflowId: string; workflowName: string }>;
  staffCount: number;
  /** Referenced by a Google group mapping (can't be deleted: IN_USE). */
  googleManaged: boolean;
  /** Hours per week one person in this puesto can take (0–80); null = no capacity set. */
  weeklyCapacityHours?: number | null;
  /** Active people who hold the puesto, by name. */
  members?: { id: string; name: string; initials: string }[];
};
export type PositionInput = { name: string; active?: boolean; weeklyCapacityHours?: number | null };

// ── People outside (CRM) ────────────────────────────────────────────────────
export type Contact = {
  id: string;
  type: ContactType;
  kind: ContactKind;
  name: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  location: string | null;
  acquisitionChannel: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ContactPerson = {
  id: string;
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  sortOrder: number;
};

export type ContactPersonInput = Omit<ContactPerson, "id" | "sortOrder"> & { id?: string };

export type ContactTag = { kind: ContactTagKind; value: string };

export type ProviderProfile = {
  subtype: ProviderSubtype;
  status: ProviderStatus | null;
  mainSpecialty: string | null;
  department: string | null;
  seniority: string | null;
  priceLevel: string | null;
  availability: string | null;
  comments: string | null;
  rating: number | null;
  startDate: string | null;
  staffId: string | null;
};

export type ClientStats = {
  totalProjects: number;
  activeProjects: number;
  firstWorkDate: string | null;
  totalContractedMxn: string;
};

export type ContactListItem = Contact & {
  primaryPerson: ContactPerson | null;
  tags: ContactTag[];
  providerProfile: ProviderProfile | null;
};

export type ContactDetail = Contact & {
  people: ContactPerson[];
  tags: ContactTag[];
  providerProfile: ProviderProfile | null;
  stats: ClientStats | null;
  projects: Array<{ id: string; name: string; status: ProjectStatus; startDate: string | null }>;
};

export type ContactInput = {
  type: ContactType;
  kind?: ContactKind;
  name: string;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  location?: string | null;
  acquisitionChannel?: string | null;
  notes?: string | null;
  people?: ContactPersonInput[];
  tags?: ContactTag[];
  providerProfile?: ProviderProfile | null;
};

// ── Method ──────────────────────────────────────────────────────────────────
/** An etapa (Presale, Diseño, Construcción). */
export type Workflow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  active: boolean;
  sortOrder: number;
  autoStart: WorkflowAutoStart;
  /** The etapa's chosen color slot (1–5); null = derived from its key / sortOrder (`etapaColorSlot`). */
  colorSlot?: EtapaColorSlot | null;
};

/** A fase of an etapa's catalog. */
export type WorkflowPhaseRef = { id: string; name: string; sortOrder: number };
export type WorkflowPhase = WorkflowPhaseRef & {
  workflowId: string;
  active: boolean;
  /** Active templates in this fase. */
  templateCount: number;
};
export type WorkflowPhaseInput = { name: string; active?: boolean };

/** Read-only: when this etapa's projects become "Listos para iniciar". Null for the first etapa. */
export type EtapaReadiness = { afterWorkflow: WorkflowRef; afterPhase: WorkflowPhaseRef } | null;

export type WorkflowTaskTemplate = {
  id: string;
  workflowId: string;
  /**
   * The template's fase. `phase_id` stays nullable in the DB until release B
   * (0025); 0024 backfills every template, so "" only shows before 0024 runs.
   */
  phaseId: string;
  phaseName: string;
  title: string;
  notes: string | null;
  defaultPriority: TaskPriority;
  commitmentOffsetDays: number | null;
  reviewOffsetDays: number | null;
  deliveryOffsetDays: number | null;
  defaultEstimatedHours?: number | null;
  sortOrder: number;
  active: boolean;
};

export type WorkflowDetail = Workflow & {
  /** Catalog order. */
  phases: WorkflowPhase[];
  templates: WorkflowTaskTemplate[];
  readiness: EtapaReadiness;
};

export type WorkflowInput = {
  key: string;
  name: string;
  description?: string | null;
  active?: boolean;
  sortOrder?: number;
  /** 1–5, or null to go back to the derived color. */
  colorSlot?: EtapaColorSlot | null;
};

export type WorkflowTaskTemplateInput = {
  /** Required: a fase of the template's etapa (else PHASE_MISMATCH). */
  phaseId: string;
  title: string;
  notes?: string | null;
  defaultPriority?: TaskPriority;
  commitmentOffsetDays?: number | null;
  reviewOffsetDays?: number | null;
  deliveryOffsetDays?: number | null;
  /** 0 < x <= 80, or null for none. */
  defaultEstimatedHours?: number | null;
  sortOrder?: number;
  active?: boolean;
};

// ── Work ────────────────────────────────────────────────────────────────────
export type Project = {
  id: string;
  code: string | null;
  name: string;
  /** Optional (ADR 0003). Admin only: null for non-admins once DTOs take a ViewerScope. */
  clientId: string | null;
  /** Who brought the project in. Admin only (null for others). */
  origin: string | null;
  /** Admin only. */
  originStaffId: string | null;
  status: ProjectStatus;
  currentWorkflowId: string | null;
  projectType: string | null;
  /** Proyectos v2 (P12): the kind of project; absent = not read. */
  projectKind?: "residencial" | "comercial" | "oficinas" | "otro" | null;
  /** Square metres, as a decimal string; absent = not read. */
  surfaceM2?: string | null;
  scope?: "diseno" | "construccion" | "diseno_construccion" | "decoracion" | null;
  description?: string | null;
  addressStreet: string | null;
  addressCity: string | null;
  addressState: string | null;
  managerId: string | null;
  coordinatorId: string | null;
  progress: number;
  startDate: string | null;
  endDate: string | null;
  contractAmountMxn: string | null;
  createdAt: string;
  updatedAt: string;
};

export type StaffRef = { id: string; name: string };
export type ContactRef = { id: string; name: string; type: ContactType };
export type WorkflowRef = {
  id: string;
  key: string;
  name: string;
  sortOrder: number;
  /** The etapa's chosen color slot, when the read carries it (`etapaColorSlot` prefers it). */
  colorSlot?: EtapaColorSlot | null;
};

/** An etapa started on a project. */
export type ProjectEtapa = WorkflowRef & { startedAt: string | null; closedAt: string | null; current: boolean };

// ── Espacios ────────────────────────────────────────────────────────────────
export type ProjectSpaceRef = { id: string; name: string };
export type ProjectSpace = ProjectSpaceRef & { projectId: string; sortOrder: number; taskCount: number };

export type ProjectListItem = Project & {
  /** Null: no client, or the viewer isn't admin. */
  client: ContactRef | null;
  currentWorkflow: WorkflowRef | null;
  /** Started etapas in etapa order, with dates and `current`. Replaces `stages`. */
  etapas: ProjectEtapa[];
  /** First catalog fase of the current etapa with open tasks. */
  activePhase: WorkflowPhaseRef | null;
  /** No current etapa (migration flag "Asignar etapa"). */
  needsEtapa: boolean;
  /** @deprecated Every stage the project is in, in workflow order; use `etapas`. */
  stages: WorkflowRef[];
  manager: StaffRef | null;
  coordinator: StaffRef | null;
  /** Active staff in `project_members`, by name (the full team avatars; "Solo míos"). */
  members: StaffRef[];
  taskCounts: { total: number; open: number; blocked: number };
  /** Open tasks of the project (same number as `taskCounts.open`; the list row's "tareas abiertas"). Absent = 0. */
  openTasks?: number;
  /** Cover thumbnail route URL, versioned by `cover_updated_at`; null shows the initials. Absent = null. */
  coverUrl?: string | null;
  /** Active members other than the Responsable: the first 4 and how many there are. Absent = nobody. */
  supportTeam?: { members: StaffRef[]; count: number };
};

/** Same audiences as task links: for the internal team or for the client. */
export type ProjectLink = {
  id: string;
  kind: TaskLinkKind;
  title: string;
  url: string;
  driveFileId: string | null;
};

export type ProjectLinkInput = { kind: TaskLinkKind; title: string; url: string };

export type ProjectDetail = Project & {
  /** Null: no client, or the viewer isn't admin. */
  client: ContactRef | null;
  currentWorkflow: WorkflowRef | null;
  etapas: ProjectEtapa[];
  needsEtapa: boolean;
  /** @deprecated Every stage the project is in, in workflow order; use `etapas`. */
  stages: WorkflowRef[];
  manager: StaffRef | null;
  coordinator: StaffRef | null;
  /** Admin only. */
  originStaff: StaffRef | null;
  /** Admins only (null for others, and for projects not imported): the monday boards it came from. */
  mondayImport: { boards: Array<{ id: string; name: string }> } | null;
  members: Array<StaffRef & { role: string | null; active: boolean }>;
  contacts: Array<ContactRef & { role: string | null }>;
  links: ProjectLink[];
};

/**
 * "+ Nuevo proyecto" (FE §3.4): the name, plus the starting etapa (#1034).
 * `startWorkflowId` missing: the first etapa starts when its auto-start is
 * `on_create`; `null`: no etapa starts; an id: that etapa starts with
 * `phaseIds` (every active fase when missing), unassigned.
 */
export type ProjectCreateInput = {
  name: string;
  startWorkflowId?: string | null;
  phaseIds?: string[];
  /** The flow the project follows; the default flow when missing. */
  flowId?: string;
};

/** The create dialog's "Etapa inicial" options: active etapas in catalog order with their active fases. */
export type ProjectCreateStartOptions = {
  /** What a create without the field starts: the first etapa when its auto-start is on, else null ("Ninguno"). */
  defaultWorkflowId: string | null;
  etapas: Array<WorkflowRef & { phases: Array<WorkflowPhaseRef & { templateCount: number }> }>;
  /**
   * The active flows, default first. The dialog shows its "Flujo" select only
   * when there is more than one. `defaultWorkflowId` is what a create in that
   * flow starts (its first etapa when its auto-start is on, else null).
   */
  flows?: Array<{ id: string; name: string; isDefault: boolean; defaultWorkflowId: string | null; workflowIds?: string[] }>;
};

export type ProjectInput = {
  code?: string | null;
  name: string;
  clientId: string | null;
  /** Admin only. */
  origin?: string | null;
  /** Admin only. */
  originStaffId?: string | null;
  status?: ProjectStatus;
  projectType?: string | null;
  addressStreet?: string | null;
  addressCity?: string | null;
  addressState?: string | null;
  managerId?: string | null;
  coordinatorId?: string | null;
  progress?: number;
  startDate?: string | null;
  endDate?: string | null;
  contractAmountMxn?: string | null;
};

export type Task = {
  id: string;
  projectId: string;
  kind: TaskKind;
  templateId: string | null;
  workflowId: string | null;
  /** A fase of the task's etapa; null = "Sin fase · revisar". */
  phaseId: string | null;
  /** An espacio of the task's project. */
  spaceId: string | null;
  /** When the task last closed; null while open. */
  closedAt: string | null;
  title: string;
  notes: string | null;
  createdById: string;
  managerId: string | null;
  status: TaskStatus;
  /** Display-only custom status; `status` remains the base status. */
  customStatusId: string | null;
  priority: TaskPriority;
  /** Manual drag order within a project; null = not manually ordered. */
  sortOrder: number | null;
  commitmentDate: string | null;
  reviewDate: string | null;
  deliveryDate: string | null;
  /** Planned hours (Calendario BE §3.5); null = none set, the template default or 1 h applies. */
  estimatedHours?: number | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};

/**
 * An admin-defined status of its own. `closes` = closes the task;
 * `countsAsCompleted` = counts as finished work (only when it closes).
 */
export type TaskStatusOption = {
  id: string;
  name: string;
  closes: boolean;
  countsAsCompleted: boolean;
  sortOrder: number;
  /** ISO timestamp; the list shows "Nuevo" for 24 h after it. */
  createdAt?: string;
};

export type TaskStatusInput = {
  name: string;
  closes?: boolean;
  /** `true` with `closes: false` → INVALID. */
  countsAsCompleted?: boolean;
  sortOrder?: number;
};

/** The newest comment of a task, as the list rows carry it (#1294); `text` is cut to its first 280 characters. */
export type TaskLastComment = { text: string; at: string; authorName: string | null };

export type TaskListItem = Task & {
  customStatus: { id: string; name: string; closes: boolean; countsAsCompleted: boolean } | null;
  /** `clientName` is null when the project has no client, or the viewer isn't admin. */
  project: { id: string; name: string; clientName: string | null };
  workflow: WorkflowRef | null;
  /** The task's fase (FE §7.1); null = "Sin fase · revisar". */
  phase: WorkflowPhaseRef | null;
  space: ProjectSpaceRef | null;
  manager: StaffRef | null;
  support: StaffRef[];
  checklist: { total: number; completed: number };
  parentTaskId: string | null;
  /** Null when the task has no parent or the parent was deleted ("Tarea padre eliminada"). */
  parentTitle: string | null;
  /** Live (not deleted, not archived) child tasks. */
  subtaskCount: number;
  subtaskDoneCount: number;
  /** Dependencies that aren't completado, deleted or archived. */
  waitingOn: number;
  /** Comentario events in the task's history; only the slim list rows carry it. */
  commentCount?: number;
  /** The newest comentario; only the slim list rows carry it, null when there is none. */
  lastComment?: TaskLastComment | null;
};

/**
 * Slim task list row (`listTaskRows`): a `TaskListItem` without the large
 * `notes` field, with every per-task count flat (one aggregate join each).
 */
export type TaskListRow = Omit<TaskListItem, "notes"> & {
  /** Live (not deleted, not archived) child tasks; same as `subtaskCount` of the item. */
  subtaskCount: number;
  /** Live child tasks in completado; same as `subtaskDoneCount`. */
  subtaskDone: number;
  /**
   * Live child tasks still open (not completado, not in a closing custom
   * status), for the "2/5" chip (#1047). Optional until the list query fills it.
   */
  subtaskOpenCount?: number;
  /** The live children's ids, in the children order (#1047); the rows come from `getTaskChildren`. */
  subtaskIds?: string[];
  /**
   * The children that match the list filters when the row is shown only as
   * the context of a matching subtask (#1047): the table renders it expanded
   * with these children (#1048). Left out when the parent itself matches.
   */
  matchedSubtaskIds?: string[];
  /** Comentario events in the task's history. */
  commentCount: number;
  attachmentCount: number;
  /** Same as `checklist.total`. */
  checklistTotal: number;
  /** Same as `checklist.completed`. */
  checklistDone: number;
  /** Dependencies that aren't completado, deleted or archived. */
  waitingOn: number;
};

/** Compact task reference for subtask and dependency lists. */
export type TaskRef = {
  id: string;
  title: string;
  status: TaskStatus;
  managerId?: string | null;
  managerName: string | null;
  commitmentDate: string | null;
};

/** Untranslated data an import kept for a row (`core.import_refs.data`). */
export type ImportData = {
  source: "monday";
  importedAt: string;
  boardName: string | null;
  groupTitle: string | null;
  data: Record<string, unknown>;
};

export type TaskChecklistItem = {
  id: string;
  title: string;
  completed: boolean;
  sortOrder: number;
};

/** Metadata only — the file bytes are fetched separately via the download route. */
export type TaskAttachment = {
  id: string;
  taskId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: StaffRef | null;
  /** Set when this is a photo attached to a specific checklist item. */
  checklistItemId: string | null;
  createdAt: string;
};

export type TaskLinkKind = "interno" | "cliente";

export type TaskLink = {
  id: string;
  taskId: string;
  kind: TaskLinkKind;
  title: string;
  url: string;
  createdAt: string;
};

export type TaskLinkInput = { kind: TaskLinkKind; title: string; url: string };

export type TaskDetail = TaskListItem & {
  createdBy: StaffRef;
  checklistItems: TaskChecklistItem[];
  attachments: TaskAttachment[];
  links: TaskLink[];
  history: HistoryEvent[];
};

export type UserTaskInput = {
  projectId: string;
  title: string;
  notes?: string | null;
  /** The task's etapa. Required: null (or an unknown etapa) → INVALID. */
  workflowId: string | null;
  /** Must belong to `workflowId` (PHASE_MISMATCH). */
  phaseId?: string | null;
  /** Must belong to `projectId` (SPACE_MISMATCH). */
  spaceId?: string | null;
  managerId?: string | null;
  supportIds?: string[];
  priority?: TaskPriority;
  commitmentDate?: string | null;
  reviewDate?: string | null;
  deliveryDate?: string | null;
};

/** Input for a child task: project, fase and etapa come from the parent; `spaceId` allowed. */
export type SubtaskInput = Omit<UserTaskInput, "projectId" | "phaseId" | "workflowId">;

/** "+ Tarea de administración": no etapa, fase or espacio; administrator assignees only. */
export type AdminTaskInput = Omit<UserTaskInput, "workflowId" | "phaseId" | "spaceId">;

export type TaskPatch = Partial<
  Pick<
    Task,
    | "title"
    | "notes"
    | "phaseId"
    | "spaceId"
    | "priority"
    | "status"
    | "managerId"
    | "commitmentDate"
    | "reviewDate"
    | "deliveryDate"
    | "workflowId"
  >
> & { /** Planned hours (Calendario BE §3.5); null clears it. */ estimatedHours?: number | null };
// `workflowId`: setting an etapa on a task without one is open to task writers;
// changing an existing etapa is admins only (`FORBIDDEN: task etapa change`)
// and clears `phaseId` when the fase isn't in the new etapa, subtasks moving
// with the parent (#1022). Admin tasks reject it (ADMIN_TASK); an unknown
// etapa or one of another project is INVALID.

/**
 * One bulk change of the task tables' selection bar (#1040), one field per
 * call. `customStatusId` sets a custom status (its base status follows);
 * `supportIds` replaces the equipo de apoyo; `dueDate` ("Vence") is written to
 * the date the column shows (`dueDateField`: the commitment date when set,
 * else the delivery date). `null` clears.
 */
export type TaskBulkPatch =
  | { status: TaskStatus }
  | { customStatusId: string }
  | { managerId: string | null }
  | { supportIds: string[] }
  | { phaseId: string | null }
  /** `dueField` names the date to write (Deshacer restores the one it cleared); default: the one "Vence" shows. */
  | { dueDate: string | null; dueField?: "commitmentDate" | "deliveryDate" }
  /** Planned hours (Calendario BE §3.5); null clears it. */
  | { estimatedHours: number | null };

/** What `bulkUpdateTasksAction` did: the ids changed and the ones skipped, with why (an error code). */
export type TaskBulkResult = {
  updated: string[];
  skipped: { id: string; reason: string }[];
  /**
   * A status change also moves the open subtasks of the tasks it names: their
   * ids are in `updated` (or `skipped`), and here is where each one was, so
   * Deshacer can put it back.
   */
  subtasks?: { id: string; parentId: string; status: TaskStatus; customStatusId: string | null }[];
};

export type TaskFilters = {
  projectId?: string;
  workflowId?: string;
  /** Only the tasks without an etapa (`workflow_id is null`). */
  withoutWorkflow?: boolean;
  phaseId?: string;
  spaceId?: string;
  /** Default excludes "admin"; admin tasks only when asked and the viewer is admin. */
  kind?: TaskKind | TaskKind[];
  status?: TaskStatus | TaskStatus[];
  managerId?: string;
  /** Only the tasks without a Responsable (`manager_id is null`). */
  unassigned?: boolean;
  involvesStaffId?: string;
  archived?: boolean;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  /**
   * Match `search` without accents or case on both sides (`foldedText`, as
   * the workspace search does). Mi espacio sets it (#1051): its search
   * filtered on the client with that folding before it paged.
   */
  searchFolded?: true;
  /** Tareas "Mostrar": open tasks, or open tasks past `coalesce(commitment, delivery)`. */
  mostrar?: "abiertas" | "en_retraso";
  /** `YYYY-MM-DD` the overdue rule compares with; default today in America/Mexico_City. */
  today?: string;
  /**
   * Mi espacio's due-date windows (#1051): `commitment_date` between `from`
   * and `to` (both inclusive, either optional), or undated with `orUndated`.
   */
  commitment?: { from?: string; to?: string; orUndated?: boolean };
  /** Tareas Proyecto multi-select (#1045): any of these projects; ANDed with `projectId`. */
  projectIds?: string[];
  /**
   * Top-level tasks only, a matching subtask bringing its parent as context
   * (#1047). The task-list loaders set it unless `TareasListFilters.topLevelOnly` is false.
   */
  topLevelOnly?: boolean;
};

// ── Starting an etapa (FE §7.1, BE §9) ────────────────────────────────────────
export type EtapaCandidateProject = {
  project: { id: string; name: string };
  currentEtapa: WorkflowRef | null;
  /** ISO; null in "Próximos". */
  readySince: string | null;
  /** "Próximos" only. */
  pending: { etapa: WorkflowRef; phase: WorkflowPhaseRef; open: number; total: number } | null;
};

export type EtapaBoard = {
  workflow: WorkflowRef;
  /** Not started here, readiness met. */
  ready: EtapaCandidateProject[];
  /** Not started here, readiness not met. */
  upcoming: EtapaCandidateProject[];
  /** Projects with this etapa started; drives "Deshacer inicio" on the project block. */
  started: Array<{
    projectId: string;
    /** Latest start batch of this etapa; null if none. */
    batchId: string | null;
    createdCount: number;
    /** No created task edited yet, and no later batch. */
    canUndo: boolean;
  }>;
};

export type StaffCandidate = { id: string; name: string; positions: string[]; openTasks: number };

export type StartEtapaPreview = {
  project: { id: string; name: string };
  workflow: WorkflowRef;
  alreadyStarted: boolean;
  /** workflow.autoStart !== "manual" */
  autoStart: boolean;
  phases: Array<{
    phase: WorkflowPhaseRef;
    /** Templates still to create (idempotent). */
    templates: Array<{ id: string; title: string }>;
    /** Templates already created on this project. */
    existing: number;
    /** Staff whose puestos list this fase. */
    candidates: StaffCandidate[];
  }>;
};

export type StartEtapaAssignment =
  | { mode: "self" }
  | { mode: "by_phase"; managers: Record<string /* phaseId */, string | null> }
  | { mode: "none" };

export type StartEtapaInput = {
  projectId: string;
  workflowId: string;
  /** Checked fases. */
  phaseIds: string[];
  assignment: StartEtapaAssignment;
  /** Admin only; sets the firm-wide setting. */
  autoStart?: boolean;
};

export type StartEtapaResult = {
  /** Null when nothing was created. */
  batchId: string | null;
  createdCount: number;
  skippedCount: number;
  /** A project_stages row was opened. */
  stageCreated: boolean;
  project: { id: string; name: string };
  workflow: WorkflowRef;
};

/**
 * Who is reading: passed from actions to repositories and DTO builders (BE §6).
 * `staffId` is the session staff id; `isAdmin` is `canSeeAdminData(user)`
 * (lib/auth/permissions.ts), which gates admin tasks, client and origin data.
 */
export type ViewerScope = { staffId: string; isAdmin: boolean };

// ── Shared ──────────────────────────────────────────────────────────────────
export type HistoryEvent = {
  id: string;
  entity: HistoryEntity;
  entityId: string;
  kind: HistoryEventKind;
  actor: StaffRef | null;
  field: string | null;
  beforeValue: string | null;
  afterValue: string | null;
  comment: string | null;
  eventAt: string;
};

export type DriveFileMeta = {
  id: string;
  googleFileId: string;
  fileName: string | null;
  mimeType: string | null;
  iconLink: string | null;
  thumbnailLink: string | null;
  webViewLink: string | null;
  /** Bytes reported by Drive; null for Google-native documents, folders or before the first sync. */
  sizeBytes?: number | null;
  syncedAt: string | null;
  /** Drive id of the folder the file sits in; a caller that doesn't know it leaves the stored one as is. */
  parentFolderId?: string | null;
  /** Drive `createdTime` (ISO); a caller that doesn't know it leaves the stored one as is. */
  driveCreatedAt?: string | null;
};

export type DriveFileInput = Omit<DriveFileMeta, "id">;

// ── Redesign contracts (BE §6) ──────────────────────────────────────────────
export * from "./redesign";
