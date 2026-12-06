import type {
  PotencialDraft,
  PotencialRow,
  PotencialesFilters,
  PotencialesKpis,
  PotencialesPageData,
} from "@/lib/types/clientes-v2";
import { PROJECT_KINDS, PROSPECT_STAGES } from "@/lib/types/proyectos-v2";

/**
 * Pure helpers of Potenciales (#1271, D2): the Registro rápido validation, the
 * cache patches behind the optimistic delete and undo (with the KPIs kept in
 * step), the URL filters and the copy. No React, no I/O.
 */

/** No activity in this many days counts as "Sin actividad" (same rule as the loader). */
export const POTENCIAL_STALE_DAYS = 30;

/** How long the "Potencial borrado" toast offers Deshacer. */
export const POTENCIAL_UNDO_MS = 6000;

/** Prefix of every cached `qk.clientes.potenciales(f)`. */
export const POTENCIALES_KEY_PREFIX = ["clientes", "potenciales"] as const;

export const POTENCIALES_COPY = {
  table: "Potenciales",
  searchLabel: "Buscar potencial",
  searchPlaceholder: "Buscar por proyecto, contacto o correo",
  tipoLabel: "Tipo de proyecto",
  tipoAll: "Todos los tipos",
  estadoLabel: "Estado",
  estadoAll: "Todos los estados",
  columns: { name: "Nombre del proyecto", kind: "Tipo de proyecto", contact: "Contacto", estado: "Estado", date: "Fecha" },
  noKind: "Sin tipo",
  noContact: "Sin contacto",
  empty: "Todavía no hay potenciales",
  emptyHint: "Registra el primero: basta el nombre y el tipo de proyecto.",
  emptyAction: "Registro rápido",
  noMatch: "Ningún potencial coincide con el filtro",
  edit: "Editar",
  convert: "Convertir en cliente",
  archive: "Archivar",
  remove: "Eliminar",
  removed: "Potencial eliminado",
  undo: "Deshacer",
  converted: "Potencial convertido en cliente",
  archived: "Potencial archivado",
  kpis: { total: "Potenciales", cotizacion: "En cotización", seguimiento: "Seguimiento", sinActividad: "Sin actividad" },
  sinActividadHint: "Sin actividad en 30 días",
  sheet: {
    title: "Registro rápido",
    editTitle: "Editar potencial",
    description: "Agrega un potencial con lo mínimo. Aparece también en Proyectos › Prospectos.",
    editDescription: "Cambia los datos del potencial.",
    name: "Nombre del proyecto",
    kind: "Tipo de proyecto",
    contact: "Contacto",
    contactHint: "Nombre de la persona",
    phone: "Teléfono",
    email: "Correo",
    estado: "Estado",
    another: "Guardar y crear otro",
    cancel: "Cancelar",
    save: "Guardar",
    saved: "Potencial registrado",
    updated: "Potencial actualizado",
  },
} as const;

export type PotencialErrors = Partial<Record<"name" | "projectKind" | "phone" | "email" | "estado", string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The digits of a typed phone number. */
export function phoneDigits(text: string): string {
  return text.replace(/\D/g, "");
}

/** Per-field errors of the Registro rápido form; an empty object means it can be saved. */
export function validatePotencialDraft(draft: PotencialDraft): PotencialErrors {
  const errors: PotencialErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = "Escribe el nombre del proyecto.";
  else if (name.length > 160) errors.name = "El nombre admite hasta 160 caracteres.";
  if (!(PROJECT_KINDS as readonly string[]).includes(draft.projectKind)) errors.projectKind = "Elige el tipo de proyecto.";
  if (!(PROSPECT_STAGES as readonly string[]).includes(draft.estado)) errors.estado = "Elige el estado.";
  const phone = draft.phone?.trim();
  if (phone && phoneDigits(phone).length !== 10) errors.phone = "Escribe el teléfono a 10 dígitos.";
  const email = draft.email?.trim();
  if (email && !EMAIL.test(email)) errors.email = "Escribe un correo válido.";
  return errors;
}

/** The draft as the action takes it: trimmed, blanks as null. */
export function normalizePotencialDraft(draft: PotencialDraft): PotencialDraft {
  const blank = (v: string | null) => (v && v.trim() ? v.trim() : null);
  return {
    name: draft.name.trim(),
    projectKind: draft.projectKind,
    contactName: blank(draft.contactName),
    phone: blank(draft.phone),
    email: blank(draft.email),
    estado: draft.estado,
  };
}

/** The national number a stored `+52 55 1234 5678` was typed as, for editing. */
export function nationalPhone(phone: string | null): string | null {
  if (!phone) return null;
  return phone.replace(/^\+52\s*/, "");
}

/** The form of a row, for "Editar". */
export function draftOfRow(row: PotencialRow): PotencialDraft {
  return {
    name: row.name,
    projectKind: row.projectKind ?? "otro",
    contactName: row.contactName,
    phone: nationalPhone(row.contactPhone),
    email: row.contactEmail,
    estado: row.estado,
  };
}

/** Whether the row has had no activity for 30 days as of `now`. */
export function isStale(row: PotencialRow, now: Date): boolean {
  const last = Date.parse(row.lastActivityAt ?? row.createdAt);
  return Number.isFinite(last) && now.getTime() - last > POTENCIAL_STALE_DAYS * 86_400_000;
}

function adjustKpis(kpis: PotencialesKpis, row: PotencialRow, sign: 1 | -1, now: Date): PotencialesKpis {
  return {
    total: kpis.total + sign,
    enCotizacion: kpis.enCotizacion + (row.estado === "propuesta_enviada" ? sign : 0),
    seguimiento: kpis.seguimiento + (row.estado === "seguimiento" ? sign : 0),
    sinActividad: kpis.sinActividad + (isStale(row, now) ? sign : 0),
  };
}

/** The data without the row (delete, archive and conversion), KPIs in step. */
export function removePotencial(data: PotencialesPageData, id: string, now: Date = new Date()): PotencialesPageData {
  const row = data.rows.find((r) => r.id === id);
  if (!row) return data;
  return { kpis: adjustKpis(data.kpis, row, -1, now), rows: data.rows.filter((r) => r.id !== id) };
}

/** The data with the row back at `index` (undo of a delete), KPIs in step. */
export function restorePotencial(
  data: PotencialesPageData,
  row: PotencialRow,
  index: number,
  now: Date = new Date(),
): PotencialesPageData {
  if (data.rows.some((r) => r.id === row.id)) return data;
  const rows = [...data.rows];
  rows.splice(Math.min(Math.max(index, 0), rows.length), 0, row);
  return { kpis: adjustKpis(data.kpis, row, 1, now), rows };
}

/** The `?q=&tipo=&estado=` part of the URL for the filters, keeping the other params (`seccion`). */
export function potencialesFiltersSearch(filters: PotencialesFilters, current: URLSearchParams): string {
  const params = new URLSearchParams(current);
  const set = (key: string, value: string | null) => {
    if (value) params.set(key, value);
    else params.delete(key);
  };
  set("q", filters.q.trim() || null);
  set("tipo", filters.tipoProyecto);
  set("estado", filters.estado);
  return params.toString();
}
