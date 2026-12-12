import { sql, type SQL, type SQLWrapper } from "drizzle-orm";
import { customType, pgSchema, timestamp } from "drizzle-orm/pg-core";

/**
 * All Cincel business tables live in the `core` Postgres schema.
 * Greenfield model (rebuild plan Part C); no legacy tables, no legacy ids.
 */
export const core = pgSchema("core");

/** Raw file bytes (Postgres `bytea`) — drizzle-orm has no built-in helper for it. */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

// ── Enums (Part C.0) ────────────────────────────────────────────────────────
// Values are ASCII codes; display labels live in the UI (Part B.5).
export const contactType = core.enum("contact_type", ["cliente", "socio", "proveedor"]);
export const contactKind = core.enum("contact_kind", ["empresa", "particular"]);
export const providerSubtype = core.enum("provider_subtype", [
  "contratista",
  "colaborador",
  "tienda",
]);
export const providerStatus = core.enum("provider_status", [
  "activo",
  "inactivo",
  "pausado",
  "prospecto",
  "lista_negra",
]);
export const staffKind = core.enum("staff_kind", ["empleado", "freelance", "servicio_social"]);
export const projectStatus = core.enum("project_status", [
  "activo",
  "pausado",
  "completado",
  "cancelado",
  // Proyectos v2 (P2): a prospect is a project row with no folders, etapa or tasks until it is promoted.
  "prospecto",
]);
/** Proyectos v2 (P2): where a prospecto stands. */
export const prospectStage = core.enum("prospect_stage", ["en_revision", "propuesta_enviada", "seguimiento"]);
/** Talentos v2: the kind of contract of a person (Información laboral). */
export const contractType = core.enum("contract_type", ["tiempo_completo", "medio_tiempo", "por_proyecto", "practicas"]);
/** Proyectos v2 (P12): backfilled from the free-text `project_type`, which stays for the "Otro" detail. */
export const projectKind = core.enum("project_kind", ["residencial", "comercial", "oficinas", "otro"]);
/** Proyectos v2: what the firm does on the project. */
export const projectScope = core.enum("project_scope", [
  "diseno",
  "construccion",
  "diseno_construccion",
  "decoracion",
]);
/** `admin`: admin-only task with no etapa, fase or espacio (project flow, BE §3.5). */
export const taskKind = core.enum("task_kind", ["workflow", "usuario", "admin"]);
export const taskStatus = core.enum("task_status", [
  "pendiente",
  "en_proceso",
  "completado",
  "bloqueado",
]);
export const taskPriority = core.enum("task_priority", ["alta", "media", "baja"]);
export const historyEntity = core.enum("history_entity", [
  "task",
  "project",
  "contact",
  "resource_link",
  "staff",
  "area",
  "workflow",
  // Redesign (BE §3.2): assistant actions on these are logged (§9.9).
  "note",
  "reminder",
  "time_entry",
  "vacation_request",
  // Calendario (BE §3.1): meetings keep their own history.
  "calendar_event",
]);
export const historyEventKind = core.enum("history_event_kind", ["comentario", "cambio"]);

// ── Redesign enums (BE §3.2) ────────────────────────────────────────────────
export const themeId = core.enum("theme_id", ["azul", "calido", "grafito"]);
export const colorMode = core.enum("color_mode", ["light", "dark", "system"]);
export const presentationStyle = core.enum("presentation_style", ["visual", "esencial", "analitico"]);
export const density = core.enum("density", ["comoda", "compacta"]);
/** How a task opens from `?tarea=` (#1301): the side sheet or the centered dialog. */
export const taskOpenMode = core.enum("task_open_mode", ["panel", "ventana"]);
export const notificationKind = core.enum("notification_kind", [
  "asignacion",
  "mencion",
  "vencimiento",
  "comentario",
  "aprobacion_cliente",
  "recordatorio",
  "sistema",
  // Calendario (BE §3.1): an invitation to a meeting or a change to one.
  "reunion",
  // Consumo (#1191): a monthly token limit threshold was crossed (sent to admins).
  "consumo_limite",
]);
// Soporte (plan soporte-milestones): solicitudes and their events.
export const supportTicketKind = core.enum("support_ticket_kind", ["error", "mejora", "pregunta"]);
export const supportTicketStatus = core.enum("support_ticket_status", [
  "nuevo",
  "en_revision",
  "planeado",
  "en_progreso",
  "resuelto",
  "descartado",
]);
export const supportTicketPriority = core.enum("support_ticket_priority", ["baja", "media", "alta"]);
export const supportEventType = core.enum("support_event_type", [
  "created",
  "status",
  "priority",
  "assignee",
  "reply",
  "note",
  "published",
  "synced",
  "duplicate",
]);
export const supportEventVisibility = core.enum("support_event_visibility", ["public", "internal"]);
export const noteColor = core.enum("note_color", ["neutral", "blue", "amber", "violet", "cyan"]);
export const reminderRepeat = core.enum("reminder_repeat", ["none", "daily", "weekly", "monthly"]);
export const timeEntrySource = core.enum("time_entry_source", ["sidebar", "login", "assistant", "auto_close"]);
export const vacationKind = core.enum("vacation_kind", ["vacaciones", "personal", "enfermedad"]);
export const vacationStatus = core.enum("vacation_status", [
  "pendiente",
  "aprobada",
  "rechazada",
  "cancelada",
  // Vacaciones (#1192): waiting for the second approver above the configured number of days.
  "en_segunda_revision",
]);
/** Vacaciones (#1192): how much of a day a request takes. */
export const vacationDuration = core.enum("vacation_duration", ["dia", "medio_dia", "horas"]);
/** Vacaciones (#1192): which half of the day a `medio_dia` request covers. */
export const vacationHalf = core.enum("vacation_half", ["am", "pm"]);
/** Vacaciones (#1192): what a ledger row records. */
export const vacationLedgerKind = core.enum("vacation_ledger_kind", ["otorgado", "tomado", "ajuste", "arrastre", "vence"]);
/** Vacaciones (#1192): a statutory (LFT) or a company holiday. */
export const holidayKind = core.enum("holiday_kind", ["ley", "empresa"]);
/** Horario (#1193): where a jornada or a segment of it takes place. */
export const workLocationKind = core.enum("work_location_kind", ["oficina", "home_office", "obra", "otro"]);
/** Horario (#1193): the kind of a registered work site. */
export const workSiteKind = core.enum("work_site_kind", ["oficina", "obra"]);
/** Horario (#1193): the optional browser check against a site's radius; the person's coordinates are never stored. */
export const locationVerification = core.enum("location_verification", ["sin_verificar", "dentro", "fuera"]);
/** Consumo (#1187): state of a cached answer of the billing service. */
export const billingSnapshotStatus = core.enum("billing_snapshot_status", ["ok", "stale", "error"]);
/** Consumo (#1190): a per-person override of the usage visibility policy ("Hereda del rol" is no row). */
export const usageVisibilityOverride = core.enum("usage_visibility_override", ["siempre", "nunca"]);
export const assistantRole = core.enum("assistant_role", ["user", "assistant", "system", "tool"]);
export const assistantActionStatus = core.enum("assistant_action_status", [
  "proposed",
  "confirmed",
  "cancelled",
  "done",
  "failed",
]);
/** Email delivery state of a notification row (BE §3.5, review B10). */
export const notificationEmailStatus = core.enum("notification_email_status", ["none", "pending", "sent", "failed"]);

// ── Shared column fragments ─────────────────────────────────────────────────
/** `stamps` in the model: one created_at / updated_at timestamptz per row. */
export const stamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** `soft` in the model: rows are never hard-deleted; `where live` = deleted_at is null. */
export const soft = {
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
};

// ── Search folding (lib/search/search.ts) ────────────────────────────────────
/** Accented letters and their plain forms, folded by `translate(lower(x))` in search. */
export const FOLD_FROM_CHARS = "áàäâãåéèëêíìïîóòöôõúùüûñç";
export const FOLD_TO_CHARS = "aaaaaaeeeeiiiiooooouuuunc";

/**
 * The folded text search compares: lower case, accents removed, null as ''.
 * The translate strings are literals so trigram indexes on this expression
 * (`foldedTrgm`) match the search queries exactly.
 */
export function foldedText(column: SQLWrapper): SQL<string> {
  return sql<string>`translate(lower(coalesce(${column}, '')), ${sql.raw(`'${FOLD_FROM_CHARS}'`)}, ${sql.raw(`'${FOLD_TO_CHARS}'`)})`;
}

/** Index expression for a GIN trigram index on `foldedText(column)`. */
export function foldedTrgm(column: SQLWrapper): SQL {
  return sql`${foldedText(column)} gin_trgm_ops`;
}

// ── Calendario enums (BE §3.1) ──────────────────────────────────────────────
export const calendarEventSource = core.enum("calendar_event_source", ["cincel", "google"]);
export const calendarEventStatus = core.enum("calendar_event_status", ["confirmada", "cancelada"]);
export const attendeeResponse = core.enum("attendee_response", ["pendiente", "acepta", "rechaza", "tentativo"]);
export const meetingMinutesStatus = core.enum("meeting_minutes_status", ["borrador", "lista", "enviada"]);
export const proposalKind = core.enum("proposal_kind", [
  "mover_tareas",
  "crear_reunion",
  "editar_reunion",
  "cancelar_reunion",
  "repartir",
  "resolver_traslape",
  "pasar_a_manana",
  "planear_semana",
  "crear_tareas_minuta",
]);
export const proposalStatus = core.enum("proposal_status", [
  "propuesta",
  "aplicada",
  "parcial",
  "cancelada",
  "expirada",
  "deshecha",
]);
