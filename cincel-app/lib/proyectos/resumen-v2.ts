/**
 * Proyecto · Resumen v2 view models (#1213, plan `docs/phases/proyectos-v2-milestones.md`).
 * Pure and client-safe: turns what the Resumen loads into the rows of the
 * Información general and Cliente cards, the team load badge, the three-line
 * activity feed and the links of the "abiertas" and "vencidas" chips. The
 * server fields (`info`, `clientCard`, `activity`, `teamLoadLevel`, #1212)
 * win when present; otherwise the same facts are derived from the project.
 */
import {
  activityItems,
  relativeWhen,
  shortDate,
  type ProjectSummaryInput,
  type TeamLoad,
} from "@/lib/proyectos/project-summary";
import type { HistoryEvent, ProjectStatus } from "@/lib/types/core";
import {
  PROJECT_KIND_LABEL,
  PROJECT_SCOPE_LABEL,
  type ActivityEntry,
  type ProjectClientCard,
  type ProjectInfo,
  type TeamLoadLevel,
} from "@/lib/types/proyectos-v2";

/** Lines of "Actividad reciente" in the v2 Resumen (P11). */
export const RESUMEN_V2_ACTIVITY = 3;

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "30 abr 2027"; "" for something that is not a `YYYY-MM-DD` date. */
export function longDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
}

// ── Información general ─────────────────────────────────────────────────────

/** The key facts: the server's `info`, else what `project` already carries. */
export function resumenInfo(data: Pick<ProjectSummaryInput, "project" | "info">): ProjectInfo {
  if (data.info) return data.info;
  const { project } = data;
  return {
    projectKind: null,
    projectType: project.projectType,
    surfaceM2: null,
    scope: null,
    description: null,
    addressStreet: project.addressStreet,
    addressCity: project.addressCity,
    addressState: project.addressState,
    startDate: project.startDate,
    endDate: project.endDate,
    managerName: project.manager?.name ?? null,
  };
}

export type InfoFactKey = "tipo" | "superficie" | "alcance" | "direccion" | "inicio" | "entrega" | "responsable" | "descripcion";

export type InfoFact = { key: InfoFactKey; term: string; value: string };

const M2 = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });

/** "Casa habitación", "Residencial · Casa habitación"; "Otro" shows its free-text detail. */
function kindText(info: ProjectInfo): string | null {
  const kind = info.projectKind ? PROJECT_KIND_LABEL[info.projectKind] : null;
  const detail = info.projectType?.trim() || null;
  if (kind && info.projectKind !== "otro" && !detail) return kind;
  if (kind && info.projectKind !== "otro" && detail) {
    return detail.localeCompare(kind, "es", { sensitivity: "base" }) === 0 ? kind : `${kind} · ${detail}`;
  }
  return detail ?? kind;
}

function addressText(info: ProjectInfo): string | null {
  const parts = [info.addressStreet, info.addressCity, info.addressState].map((p) => p?.trim()).filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

/** The rows of the Información general card, leaving out what the project lacks. */
export function infoFacts(info: ProjectInfo): InfoFact[] {
  const facts: Array<InfoFact | null> = [
    kindText(info) ? { key: "tipo", term: "Tipo", value: kindText(info) as string } : null,
    info.surfaceM2 !== null && info.surfaceM2 > 0 ? { key: "superficie", term: "Superficie", value: `${M2.format(info.surfaceM2)} m²` } : null,
    info.scope ? { key: "alcance", term: "Alcance", value: PROJECT_SCOPE_LABEL[info.scope] } : null,
    addressText(info) ? { key: "direccion", term: "Dirección", value: addressText(info) as string } : null,
    longDate(info.startDate) ? { key: "inicio", term: "Inicio", value: longDate(info.startDate) } : null,
    longDate(info.endDate) ? { key: "entrega", term: "Entrega final", value: longDate(info.endDate) } : null,
    info.managerName?.trim() ? { key: "responsable", term: "Responsable", value: info.managerName.trim() } : null,
    info.description?.trim() ? { key: "descripcion", term: "Descripción", value: info.description.trim() } : null,
  ];
  return facts.filter((fact): fact is InfoFact => fact !== null);
}

// ── Cliente ─────────────────────────────────────────────────────────────────

/** The Cliente card: the server's `clientCard`, else the client and first contact of `project`. Null without `showClientContacts`. */
export function resumenClientCard(
  data: Pick<ProjectSummaryInput, "project" | "clientCard" | "showClientContacts">,
): ProjectClientCard | null {
  if (!data.showClientContacts) return null;
  if (data.clientCard !== undefined) return data.clientCard;
  const { client, contacts } = data.project;
  if (!client) return null;
  const contact = contacts.find((c) => c.id !== client.id) ?? null;
  return { clientId: client.id, name: client.name, contactName: contact?.name ?? null, email: null, phone: null };
}

export type ClientFact = { key: "contacto" | "correo" | "telefono"; term: string; value: string; href: string | null };

/** The contact rows under the company block: name, mail and phone, each a link when it can be. */
export function clientFacts(card: ProjectClientCard): ClientFact[] {
  const facts: Array<ClientFact | null> = [
    card.contactName?.trim() ? { key: "contacto", term: "Contacto", value: card.contactName.trim(), href: null } : null,
    card.email?.trim() ? { key: "correo", term: "Correo", value: card.email.trim(), href: `mailto:${card.email.trim()}` } : null,
    card.phone?.trim()
      ? { key: "telefono", term: "Teléfono", value: card.phone.trim(), href: `tel:${card.phone.replace(/[^\d+]/g, "")}` }
      : null,
  ];
  return facts.filter((fact): fact is ClientFact => fact !== null);
}

// ── Equipo ──────────────────────────────────────────────────────────────────

/** P10: Baja under 60 %, Media 60 to 90 %, Alta over 90 %. */
export function loadLevelOfPct(pct: number): TeamLoadLevel {
  if (pct > 90) return "alta";
  if (pct >= 60) return "media";
  return "baja";
}

/**
 * The team badge: the server's `teamLoadLevel` when it sent one (null hides
 * it), else the average load of the members that have a capacity; null when
 * none has (ADR 0006).
 */
export function resumenTeamLoadLevel(
  data: Pick<ProjectSummaryInput, "teamLoadLevel" | "teamLoad">,
  memberIds: readonly string[],
): TeamLoadLevel | null {
  if (data.teamLoadLevel !== undefined) return data.teamLoadLevel;
  const loads = memberIds
    .map((id) => data.teamLoad[id])
    .filter((load): load is TeamLoad[string] => load !== undefined && load.capacity > 0);
  if (loads.length === 0) return null;
  return loadLevelOfPct(loads.reduce((sum, load) => sum + load.loadPct, 0) / loads.length);
}

// ── Header and chips ────────────────────────────────────────────────────────

/** The status Badge of the header: "En curso", "En pausa", "Terminado"; null for the other statuses. */
export function projectStatusBadge(status: ProjectStatus | null | undefined): { label: string; variant: "success" | "warning" | "secondary" } | null {
  if (status === "activo") return { label: "En curso", variant: "success" };
  if (status === "pausado") return { label: "En pausa", variant: "warning" };
  if (status === "completado") return { label: "Terminado", variant: "secondary" };
  return null;
}

/** "Cliente · Entrega final: 30 abr 2027", leaving out what is missing. */
export function headerSubtitle(project: { clientName?: string | null; endDate?: string | null }): string {
  const client = project.clientName?.trim();
  const end = longDate(project.endDate);
  return [client || null, end ? `Entrega final: ${end}` : null].filter(Boolean).join(" · ");
}

/** The main Tareas page filtered by project and by `mostrar=abiertas` or `mostrar=vencidas`. */
export function tareasChipHref(projectId: string, kind: "abiertas" | "vencidas"): string {
  return `/tareas?proyecto=${encodeURIComponent(projectId)}&mostrar=${kind}`;
}

// ── Actividad ───────────────────────────────────────────────────────────────

export type ActivityLine = { id: string; actor: string; text: string; when: string; href: string | null; kind: ActivityEntry["kind"] };

/** The three lines of "Actividad reciente": the server's merged feed, else the bitácora's newest events. */
export function resumenActivity(
  data: Pick<ProjectSummaryInput, "activity" | "etapaCatalog">,
  events: HistoryEvent[],
  now: Date,
): ActivityLine[] {
  if (data.activity) {
    return data.activity.slice(0, RESUMEN_V2_ACTIVITY).map((entry) => ({
      id: entry.id,
      actor: entry.actorName ?? "Sistema",
      text: entry.text,
      when: relativeWhen(entry.at, now),
      href: entry.href,
      kind: entry.kind,
    }));
  }
  const byId = new Map(events.map((event) => [event.id, event]));
  return activityItems(events, data.etapaCatalog, now, RESUMEN_V2_ACTIVITY).map((item) => ({
    id: item.id,
    actor: item.actor?.name ?? "Sistema",
    text: [item.verb, item.object].filter(Boolean).join(" "),
    when: item.when,
    href: null,
    kind: byId.get(item.id)?.entity === "project" ? "proyecto" : "tarea",
  }));
}

/** A "Próxima entrega" line: "Entrega de muros · 3 nov". */
export function nextLabel(next: { title: string; date: string } | null): { label: string; date: string | null } | null {
  return next ? { label: next.title, date: next.date ? shortDate(next.date) : null } : null;
}
