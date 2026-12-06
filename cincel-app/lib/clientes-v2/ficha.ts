/**
 * Pure rules of the client page (#1274, plan D3, D6, D7): the estado, the
 * nivel de relación and the mapping of a project row. No database and no
 * `server-only`, so the loader and its tests share them.
 */
import { projectCoverUrl } from "@/lib/proyectos-v2/cover-url";
import { PROJECT_SCOPE_LABEL, type ProjectScope } from "@/lib/types/proyectos-v2";
import type {
  ClienteContactoPrincipal,
  ClienteDocumento,
  ClienteEstado,
  ClienteFicha,
  ClienteKind,
  ClienteNota,
  ClienteProyecto,
} from "@/lib/types/clientes-v2";

/** The project statuses that count for a client (prospects and cancelled ones do not). */
export type ClienteProjectStatus = "activo" | "pausado" | "completado";

export const CLIENTE_PROJECT_STATUSES: readonly ClienteProjectStatus[] = ["activo", "pausado", "completado"];

export const PROJECT_STATUS_TO_ESTADO: Record<ClienteProjectStatus, Exclude<ClienteEstado, "activo">> = {
  activo: "en_curso",
  pausado: "en_pausa",
  completado: "terminado",
};

/** One project of the client, as read from the database. */
export type ClienteProjectInput = {
  id: string;
  name: string;
  status: ClienteProjectStatus;
  scope: ProjectScope | null;
  /** `numeric` comes as text. */
  surfaceM2: string | number | null;
  startDate: string | null;
  endDate: string | null;
  closedAt: Date | null;
  createdAt: Date;
  coverDriveFileId: string | null;
  coverUpdatedAt: Date | null;
  photosFolderId: string | null;
};

/** Latest first: by start date (else creation), then id. */
export function sortProjectsLatestFirst<T extends Pick<ClienteProjectInput, "id" | "startDate" | "createdAt">>(
  projects: readonly T[],
): T[] {
  const key = (p: T) => p.startDate ?? p.createdAt.toISOString().slice(0, 10);
  return [...projects].sort((a, b) => {
    const byDate = key(b).localeCompare(key(a));
    if (byDate !== 0) return byDate;
    const byCreated = b.createdAt.getTime() - a.createdAt.getTime();
    return byCreated !== 0 ? byCreated : b.id.localeCompare(a.id);
  });
}

/** D3: "Activo" while a project is en curso or there is none yet; else the state of the latest project. */
export function computeClienteEstado(latestFirst: readonly Pick<ClienteProjectInput, "status">[]): ClienteEstado {
  if (latestFirst.length === 0 || latestFirst.some((p) => p.status === "activo")) return "activo";
  return PROJECT_STATUS_TO_ESTADO[latestFirst[0]!.status];
}

export function hasProjectCover(p: {
  coverDriveFileId: string | null;
  coverUpdatedAt: Date | string | null;
  photosFolderId: string | null;
}): boolean {
  return Boolean(p.coverDriveFileId || p.coverUpdatedAt || p.photosFolderId);
}

/** D6: the cover route URL of a project, or null (initials). */
export function coverUrlOf(p: ClienteProjectInput, w: 128 | 256 | 640 = 128): string | null {
  return hasProjectCover(p) ? projectCoverUrl(p.id, p.coverUpdatedAt, w) : null;
}

/** D6: the cover of the latest project that has one. */
export function clientCoverUrl(latestFirst: readonly ClienteProjectInput[]): string | null {
  const withCover = latestFirst.find(hasProjectCover);
  return withCover ? coverUrlOf(withCover, 256) : null;
}

export function toClienteProyecto(p: ClienteProjectInput): ClienteProyecto {
  const m2 = p.surfaceM2 === null ? null : Number(p.surfaceM2);
  return {
    id: p.id,
    name: p.name,
    coverUrl: coverUrlOf(p),
    scope: p.scope ? PROJECT_SCOPE_LABEL[p.scope] : null,
    surfaceM2: m2 !== null && Number.isFinite(m2) ? m2 : null,
    estado: PROJECT_STATUS_TO_ESTADO[p.status],
    startDate: p.startDate,
    endDate: p.endDate,
  };
}

/** Whole months from `from` to `to`, never negative. */
export function monthsBetween(from: Date, to: Date): number {
  const months = (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
  return Math.max(0, months - (to.getDate() < from.getDate() ? 1 : 0));
}

/** Months after which a client that has no project en curso counts as inactive. */
export const RELATION_RECENCY_MONTHS = 24;

/**
 * D7: nivel de relación, 0 to 100. Up to 50 points from proyectos realizados
 * (5 or more is the maximum), up to 20 from proyectos en curso (2 or more),
 * up to 30 from how recent the last project is (all of it while one is en
 * curso, none after 24 months). A client without projects is 0.
 */
export function computeRelationLevel(input: {
  projectsDone: number;
  projectsInProgress: number;
  /** Date of the most recent project activity; null without projects. */
  lastProjectAt: Date | null;
  now: Date;
}): number {
  const { projectsDone, projectsInProgress, lastProjectAt, now } = input;
  if (projectsDone + projectsInProgress === 0 && !lastProjectAt) return 0;
  const done = (Math.min(projectsDone, 5) / 5) * 50;
  const current = (Math.min(projectsInProgress, 2) / 2) * 20;
  const recency =
    projectsInProgress > 0
      ? 1
      : lastProjectAt
        ? Math.max(0, 1 - monthsBetween(lastProjectAt, now) / RELATION_RECENCY_MONTHS)
        : 0;
  return Math.round(done + current + recency * 30);
}

/** The most recent date of a project's life, for the recency of the relation. */
export function projectLastActivity(p: Pick<ClienteProjectInput, "closedAt" | "endDate" | "startDate" | "createdAt">): Date {
  if (p.closedAt) return p.closedAt;
  const iso = p.endDate ?? p.startDate;
  return iso ? new Date(`${iso}T12:00:00Z`) : p.createdAt;
}

// ── Assembling the page ─────────────────────────────────────────────────────

export type ClienteContactInput = {
  id: string;
  name: string;
  kind: ClienteKind;
  email: string | null;
  phone: string | null;
  website: string | null;
  location: string | null;
  acquisitionChannel: string | null;
  legalName: string | null;
  industry: string | null;
  archivedAt: Date | null;
  createdAt: Date;
};

export type ClientePersonInput = {
  id: string;
  name: string;
  role: string | null;
  phone: string | null;
  email: string | null;
  isPrimary: boolean;
  sortOrder: number;
};

export type ClienteNoteInput = {
  id: string;
  authorId: string | null;
  authorName: string | null;
  hasAuthorPhoto: boolean;
  body: string;
  createdAt: Date;
};

export type AssembleClienteFichaInput = {
  contact: ClienteContactInput;
  people: readonly ClientePersonInput[];
  projects: readonly ClienteProjectInput[];
  notes: readonly ClienteNoteInput[];
  notesTotal: number;
  documents: ClienteDocumento[] | null;
  viewer: { staffId: string; isAdmin: boolean };
  can: ClienteFicha["can"];
  now: Date;
};

/** Principal contact first, then the saved order, then the name. */
export function sortContactsPrincipalFirst(people: readonly ClientePersonInput[]): ClienteContactoPrincipal[] {
  return [...people]
    .sort(
      (a, b) =>
        Number(b.isPrimary) - Number(a.isPrimary) ||
        a.sortOrder - b.sortOrder ||
        a.name.localeCompare(b.name, "es", { sensitivity: "base" }),
    )
    .map((p) => ({ id: p.id, name: p.name, role: p.role, phone: p.phone, email: p.email, isPrimary: p.isPrimary }));
}

export function toClienteNota(n: ClienteNoteInput, viewer: AssembleClienteFichaInput["viewer"]): ClienteNota {
  return {
    id: n.id,
    authorId: n.authorId,
    authorName: n.authorName,
    authorPhotoUrl: n.authorId && n.hasAuthorPhoto ? `/api/staff/${n.authorId}/photo` : null,
    body: n.body,
    createdAt: n.createdAt.toISOString(),
    canEdit: viewer.isAdmin || (n.authorId !== null && n.authorId === viewer.staffId),
  };
}

/** The whole client page from what the loader read. */
export function assembleClienteFicha(input: AssembleClienteFichaInput): ClienteFicha {
  const { contact, now } = input;
  const projects = sortProjectsLatestFirst(input.projects);
  const contacts = sortContactsPrincipalFirst(input.people);
  const principal = contacts[0] ?? null;

  const projectsDone = projects.filter((p) => p.status === "completado").length;
  const projectsInProgress = projects.filter((p) => p.status === "activo").length;
  const latest = projects[0] ?? null;
  const firstStart = projects
    .map((p) => p.startDate)
    .filter((d): d is string => Boolean(d))
    .sort()[0];
  const lastActivity = projects.length
    ? new Date(Math.max(...projects.map((p) => projectLastActivity(p).getTime())))
    : null;

  const estado = computeClienteEstado(projects);

  return {
    id: contact.id,
    name: contact.name,
    kind: contact.kind,
    email: contact.email ?? principal?.email ?? contacts.find((c) => c.email)?.email ?? null,
    phone: contact.phone ?? principal?.phone ?? contacts.find((c) => c.phone)?.phone ?? null,
    coverUrl: clientCoverUrl(projects),
    archivedAt: contact.archivedAt ? contact.archivedAt.toISOString() : null,
    info: {
      legalName: contact.legalName,
      industry: contact.industry,
      address: contact.location,
      website: contact.website,
      acquisitionChannel: contact.acquisitionChannel,
    },
    contacts,
    relation: {
      estado,
      since: firstStart ?? contact.createdAt.toISOString().slice(0, 10),
      projectsDone,
      projectsInProgress,
      lastProject: latest ? { id: latest.id, name: latest.name } : null,
      level: computeRelationLevel({ projectsDone, projectsInProgress, lastProjectAt: lastActivity, now }),
    },
    projects: projects.map(toClienteProyecto),
    documents: input.documents,
    notes: { latest: input.notes.slice(0, 3).map((n) => toClienteNota(n, input.viewer)), total: input.notesTotal },
    can: input.can,
  };
}
