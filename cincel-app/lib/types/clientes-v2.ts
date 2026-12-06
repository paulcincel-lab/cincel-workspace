/**
 * Clientes v2 contracts (#1267, plan `docs/phases/clientes-talentos-v2-milestones.md`):
 * the shared names of the Clientes area, Potenciales, Archivados and the client
 * page. Plain types and constants, client-safe; Phases 1 and 2 are coded
 * against these while the stubs return empty defaults.
 */
import type { ProjectKind, ProspectStage } from "@/lib/types/proyectos-v2";

// ── Sections (D1) ───────────────────────────────────────────────────────────

/** The section tabs of `/clientes` (`?seccion=`); "activos" is the default. */
export type ClientesSection = "activos" | "potenciales" | "archivados";

export const CLIENTES_SECTIONS: readonly ClientesSection[] = ["activos", "potenciales", "archivados"];

export const CLIENTES_SECTION_LABEL: Record<ClientesSection, string> = {
  activos: "Clientes",
  potenciales: "Potenciales",
  archivados: "Archivados",
};

/** Rows per page of the clients table (cursor paging). */
export const CLIENTES_PAGE_SIZE = 50;

/** Longest note (database check). */
export const CLIENT_NOTE_MAX = 1000;

/** The count of each section tab. Archived clients are in `archivados` only (D4). */
export type ClientesCounts = Record<ClientesSection, number>;

// ── Clientes activos (D3) ───────────────────────────────────────────────────

/**
 * A client's estado (D3): the state of its latest project, or "activo" when it
 * has a project en curso or none yet.
 */
export type ClienteEstado = "activo" | "en_curso" | "en_pausa" | "terminado";

export const CLIENTE_ESTADOS: readonly ClienteEstado[] = ["activo", "en_curso", "en_pausa", "terminado"];

export const CLIENTE_ESTADO_LABEL: Record<ClienteEstado, string> = {
  activo: "Activo",
  en_curso: "En curso",
  en_pausa: "En pausa",
  terminado: "Terminado",
};

export type ClienteKind = "empresa" | "particular";

export const CLIENTE_KIND_LABEL: Record<ClienteKind, string> = {
  empresa: "Empresa",
  particular: "Particular",
};

/** The kind label of the client page header. */
export const CLIENTE_KIND_HEADER_LABEL: Record<ClienteKind, string> = {
  empresa: "Cliente corporativo",
  particular: "Cliente particular",
};

export type ClientesSortColumn = "name" | "projects" | "since";

export type ClientesFilters = {
  q: string;
  estado: ClienteEstado | null;
  tipo: ClienteKind | null;
  giro: string | null;
  orderBy: ClientesSortColumn;
  orderDir: "asc" | "desc";
  /** Cursor of the next page; left out for the first. */
  cursor?: string | null;
};

export type ClienteProjectRef = { id: string; name: string };

/** One row of the clients table. No Drive call is needed to render it. */
export type ClienteRow = {
  id: string;
  name: string;
  legalName: string | null;
  kind: ClienteKind;
  /** Giro. */
  industry: string | null;
  projectCount: number;
  lastProject: ClienteProjectRef | null;
  estado: ClienteEstado;
  /** ISO date: the first project's start, else `created_at`. */
  relationSince: string;
  /** Cover route URL of the latest project (D6); null shows the initials. */
  coverUrl: string | null;
};

/** The four KPI tiles of slide 14. */
export type ClientesKpis = {
  total: number;
  activos: number;
  potenciales: number;
  enPropuesta: number;
};

export type ClientesPageData = {
  counts: ClientesCounts;
  kpis: ClientesKpis;
  rows: ClienteRow[];
  /** Existing giro values, for the filter and the form suggestions. */
  giros: string[];
  nextCursor: string | null;
};

// ── Potenciales (D2) ────────────────────────────────────────────────────────

/** Estado of a potencial: today's three prospect stages until D2 is confirmed. */
export type PotencialEstado = ProspectStage;

export type PotencialesFilters = {
  q: string;
  tipoProyecto: ProjectKind | null;
  estado: PotencialEstado | null;
};

/** One row of the Potenciales table: a prospect project with its contact. Not a link: no page of their own. */
export type PotencialRow = {
  id: string;
  name: string;
  projectKind: ProjectKind | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  estado: PotencialEstado;
  /** ISO timestamp of the creation. */
  createdAt: string;
  /** ISO timestamp of the latest activity; drives "Sin actividad" (30 days). */
  lastActivityAt: string | null;
};

export type PotencialesKpis = {
  total: number;
  enCotizacion: number;
  seguimiento: number;
  sinActividad: number;
};

export type PotencialesPageData = {
  kpis: PotencialesKpis;
  rows: PotencialRow[];
};

/** The "Registro rápido" form. */
export type PotencialDraft = {
  name: string;
  projectKind: ProjectKind;
  contactName: string | null;
  /** National number, the form adds +52. */
  phone: string | null;
  email: string | null;
  estado: PotencialEstado;
};

// ── Archivados (D4) ─────────────────────────────────────────────────────────

export type ArchivadosFilters = {
  q: string;
  giro: string | null;
};

export type ArchivadoRow = {
  id: string;
  name: string;
  legalName: string | null;
  industry: string | null;
  projectCount: number;
  lastProject: ClienteProjectRef | null;
  /** ISO timestamp of `archived_at`. */
  archivedAt: string;
  coverUrl: string | null;
};

/** What the archive confirmation says: projects en curso stay as they are. */
export type ClienteArchivePreview = { inProgress: number };

export type ArchivadosPageData = {
  rows: ArchivadoRow[];
  giros: string[];
};

// ── Ficha de cliente (D3, D6, D7, D8, D9) ───────────────────────────────────

export type ClienteContactoPrincipal = {
  id: string;
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
};

export type ClienteProyecto = {
  id: string;
  name: string;
  coverUrl: string | null;
  /** Alcance label, e.g. "Diseño y construcción". */
  scope: string | null;
  surfaceM2: number | null;
  estado: Exclude<ClienteEstado, "activo">;
  startDate: string | null;
  endDate: string | null;
};

/** A Drive file of the client's projects (D8): read-only, never uploaded here. */
export type ClienteDocumento = {
  driveFileId: string;
  name: string;
  mimeType: string | null;
  projectId: string;
  projectName: string;
  /** ISO timestamp. */
  modifiedAt: string;
  webViewLink: string | null;
};

export type ClienteNota = {
  id: string;
  authorId: string | null;
  /** Null for the note migrated from the old `notes` field. */
  authorName: string | null;
  authorPhotoUrl: string | null;
  body: string;
  /** ISO timestamp. */
  createdAt: string;
  /** Whether the viewer can edit and delete it (own note, or an administrator). */
  canEdit: boolean;
};

export type ClienteRelacion = {
  estado: ClienteEstado;
  /** ISO date. */
  since: string;
  projectsDone: number;
  projectsInProgress: number;
  lastProject: ClienteProjectRef | null;
  /** 0 to 100 (D7); null hides the bar. */
  level: number | null;
};

export type ClienteFicha = {
  id: string;
  name: string;
  kind: ClienteKind;
  email: string | null;
  phone: string | null;
  coverUrl: string | null;
  archivedAt: string | null;
  info: {
    legalName: string | null;
    industry: string | null;
    address: string | null;
    website: string | null;
    acquisitionChannel: string | null;
  };
  contacts: ClienteContactoPrincipal[];
  relation: ClienteRelacion;
  projects: ClienteProyecto[];
  /** Null when the Drive listing is not available (D8); the card says so. */
  documents: ClienteDocumento[] | null;
  /** The latest 3 and the total. */
  notes: { latest: ClienteNota[]; total: number };
  /** What the viewer may do. */
  can: { edit: boolean; archive: boolean; delete: boolean };
};

export type ClienteNotasData = { notes: ClienteNota[] };

// ── Writes ──────────────────────────────────────────────────────────────────

/** A contact person of the Nuevo / Editar cliente form (`contact_people`). */
export type ClienteContactoDraft = {
  /** Set for a person that already exists; left out for a new one. */
  id?: string;
  name: string;
  /** Puesto. */
  role: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
};

/** Most contact people one form saves. */
export const CLIENTE_CONTACTOS_MAX = 20;

/** Nuevo cliente and Editar cliente (D5). */
export type ClienteDraft = {
  name: string;
  kind: ClienteKind;
  legalName: string | null;
  industry: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  location: string | null;
  acquisitionChannel: string | null;
  /** The full contact list; when present it replaces the client's contacts. */
  contacts?: ClienteContactoDraft[];
};
