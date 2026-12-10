import type { HistoryEvent } from "@/lib/types/core";
import { formatDateDMY } from "@/lib/utils/date";

/** Display name of each id the history may mention (staff, fases, espacios, etapas, estados, proyectos). */
export type HistoryNames = ReadonlyMap<string, string>;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const UUID_ONLY = new RegExp(`^${UUID.source}$`, "i");
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMPTY = "—";

/** Spanish label (lowercase, for "Cambió …") of each audited field. */
const FIELD_LABELS: Record<string, string> = {
  title: "título",
  name: "nombre",
  notes: "descripción",
  phaseId: "fase",
  spaceId: "espacio",
  workflowId: "etapa",
  managerId: "responsable",
  status: "estado",
  estado: "estado",
  customStatusId: "estado",
  priority: "prioridad",
  commitmentDate: "fecha de compromiso",
  reviewDate: "fecha de revisión",
  deliveryDate: "fecha de entrega",
  startDate: "fecha de inicio",
  endDate: "fecha de fin",
  dueDate: "fecha límite",
  estimatedHours: "horas estimadas",
  archived: "archivada",
  deleted: "eliminada",
  created: "creación",
  clientId: "cliente",
  projectId: "proyecto",
  currentWorkflowId: "etapa actual",
  email: "correo",
  phone: "teléfono",
  role: "rol",
  description: "descripción",
  autoStart: "inicio automático",
  client: "cliente",
  members: "miembros",
  driveFolder: "carpeta de Drive",
};

const STATUS_LABELS: Record<string, string> = {
  pendiente: "Pendiente",
  en_proceso: "En proceso",
  completado: "Completado",
  bloqueado: "Bloqueado",
};

const PRIORITY_LABELS: Record<string, string> = { alta: "Alta", media: "Media", baja: "Baja" };

/** "someColumnName" / "some_column" → "some column name": never the raw column name. */
function humanize(field: string): string {
  return field
    .replace(/Id$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase();
}

export function historyFieldLabel(field: string | null): string {
  if (!field) return "un campo";
  return FIELD_LABELS[field] ?? (humanize(field) || "un campo");
}

function resolveId(value: string, names: HistoryNames | undefined): string {
  return names?.get(value) ?? EMPTY;
}

/** Replaces every id inside free text by its name, or drops it. */
function scrubIds(value: string, names: HistoryNames | undefined): string {
  const parts = value
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (UUID_ONLY.test(p) ? names?.get(p) ?? "" : p.replace(new RegExp(UUID.source, "gi"), (id) => names?.get(id) ?? "")))
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : EMPTY;
}

/** One side (before or after) of a field change as readable text; empty → "—". */
export function historyValueText(field: string | null, value: string | null, names?: HistoryNames): string {
  if (value === null || value === undefined || value.trim() === "") return EMPTY;
  if (field === "status") return STATUS_LABELS[value] ?? scrubIds(value, names);
  if (field === "priority") return PRIORITY_LABELS[value] ?? scrubIds(value, names);
  if (field === "archived" || field === "deleted" || field === "autoStart") {
    if (value === "true") return "Sí";
    if (value === "false") return "No";
  }
  if (field !== null && field.endsWith("Id")) return resolveId(value, names);
  if (field === "estimatedHours") return `${value} h`;
  if (ISO_DATE.test(value)) return formatDateDMY(value);
  if (UUID_ONLY.test(value)) return resolveId(value, names);
  return scrubIds(value, names);
}

/** Events of one entity this close to its creation belong to the creation itself. */
const CREATION_WINDOW_MS = 5000;

type HistoryChangeShape = { entity?: string; entityId: string; kind: string; field: string | null; at: number; before: string | null; after: string | null };

/**
 * Indexes of the entries worth showing: a change with nothing on either side
 * is dropped, and so are the field changes written together with the creation
 * of the same entity (the creation reads as one event).
 */
export function visibleHistoryIndexes(items: readonly HistoryChangeShape[], names?: HistoryNames): number[] {
  const created = items.filter((i) => i.kind === "cambio" && i.field === "created");
  const out: number[] = [];
  items.forEach((item, index) => {
    if (item.kind === "cambio") {
      if (item.field !== "created" && created.some((c) => c.entityId === item.entityId && Math.abs(c.at - item.at) <= CREATION_WINDOW_MS)) return;
      // A task's status ids resolve elsewhere (custom status joins), so only field changes are judged.
      if (item.entity === "task") {
        out.push(index);
        return;
      }
      if (historyValueText(item.field, item.before, names) === EMPTY && historyValueText(item.field, item.after, names) === EMPTY) return;
    }
    out.push(index);
  });
  return out;
}

/** The events of a bitácora worth showing (see `visibleHistoryIndexes`). */
export function visibleHistoryEvents(events: readonly HistoryEvent[], names?: HistoryNames): HistoryEvent[] {
  const shapes = events.map((e) => ({
    entity: e.entity,
    entityId: e.entityId,
    kind: e.kind,
    field: e.field,
    at: new Date(e.eventAt).getTime(),
    before: e.beforeValue,
    after: e.afterValue,
  }));
  return visibleHistoryIndexes(shapes, names).map((i) => events[i]);
}

/** One-line text for a bitácora entry: the comment, or the field change. */
export function historyEventText(item: HistoryEvent, names?: HistoryNames): string {
  if (item.kind === "comentario") return item.comment ?? "";
  if (item.field === "created") {
    return item.entity === "project" ? "Creó el proyecto" : item.entity === "task" ? "Creó la tarea" : "Creó el registro";
  }
  const before = historyValueText(item.field, item.beforeValue, names);
  const after = historyValueText(item.field, item.afterValue, names);
  // A task's etapa move stores the etapa names (`updateTask`, #1022).
  if (item.field === "etapa") return `Movió la tarea de ${before} a ${after}`;
  // The equipo de apoyo stores the names (`setTaskSupport`, #1038); "" is nobody.
  if (item.field === "support") return `Cambió el equipo de apoyo: ${before} → ${after}`;
  return `Cambió ${historyFieldLabel(item.field)}: ${before} → ${after}`;
}
