/**
 * Pure helpers of the client page `/clientes/[id]` (#1275): tabs, dates,
 * links and the contact list edits. Client-safe, no I/O.
 */
import { formatWorkspaceDate } from "@/lib/dates/zoned-formatters";
import type { ClienteEstado, ClienteContactoPrincipal } from "@/lib/types/clientes-v2";
import type { ContactPersonInput } from "@/lib/types/core";

// ── Tabs ────────────────────────────────────────────────────────────────────

export type ClienteFichaTab = "resumen" | "proyectos" | "documentos" | "contactos" | "notas";

export const CLIENTE_FICHA_TABS: readonly ClienteFichaTab[] = ["resumen", "proyectos", "documentos", "contactos", "notas"];

export const CLIENTE_FICHA_TAB_LABEL: Record<ClienteFichaTab, string> = {
  resumen: "Resumen",
  proyectos: "Proyectos",
  documentos: "Documentos",
  contactos: "Contactos",
  notas: "Notas",
};

/** The tab of `?tab=`; anything unknown is the Resumen. */
export function parseFichaTab(raw: string | string[] | null | undefined): ClienteFichaTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return CLIENTE_FICHA_TABS.find((tab) => tab === value) ?? "resumen";
}

export function clienteFichaHref(clientId: string, tab: ClienteFichaTab = "resumen"): string {
  const base = `/clientes/${encodeURIComponent(clientId)}`;
  return tab === "resumen" ? base : `${base}?tab=${tab}`;
}

// ── Dates and numbers (workspace time zone, with the year) ──────────────────

/** "15 mar 2024"; "—" without a readable date. */
export function formatFichaDate(value: string | null | undefined): string {
  if (!value) return "—";
  return formatWorkspaceDate(value, { day: "numeric", month: "short", year: "numeric" }) ?? "—";
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "Marzo 2024": the start of the relationship. */
export function formatRelationSince(value: string | null | undefined): string {
  if (!value) return "—";
  const text = formatWorkspaceDate(value, { month: "long", year: "numeric" });
  return text ? capitalize(text.replace(/\s+de\s+/i, " ")) : "—";
}

/** "sep 2026 – oct 2026"; one side alone when the other is missing; "—" without either. */
export function formatProjectRange(start: string | null | undefined, end: string | null | undefined): string {
  const month = (value: string | null | undefined) =>
    value ? (formatWorkspaceDate(value, { month: "short", year: "numeric" }) ?? null) : null;
  const from = month(start);
  const to = month(end);
  if (from && to) return `${from} – ${to}`;
  return from ?? to ?? "—";
}

/** "158 m²" with es-MX grouping; null without a surface. */
export function formatSurface(m2: number | null | undefined): string | null {
  if (m2 === null || m2 === undefined || !Number.isFinite(m2)) return null;
  return `${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(m2)} m²`;
}

export function projectsCountLabel(count: number): string {
  return count === 1 ? "1 proyecto" : `${new Intl.NumberFormat("es-MX").format(count)} proyectos`;
}

export function filesCountLabel(count: number): string {
  return count === 1 ? "1 archivo" : `${new Intl.NumberFormat("es-MX").format(count)} archivos`;
}

// ── Links ───────────────────────────────────────────────────────────────────

export function mailtoHref(email: string | null | undefined): string | null {
  const value = email?.trim();
  return value ? `mailto:${value}` : null;
}

/** `tel:` keeps the digits and a leading plus. */
export function telHref(phone: string | null | undefined): string | null {
  const value = phone?.trim();
  if (!value) return null;
  const digits = value.replace(/[^\d+]/g, "");
  return digits ? `tel:${digits}` : null;
}

/** An absolute http(s) URL for a website typed with or without the scheme; null when it is not a web address. */
export function websiteHref(website: string | null | undefined): string | null {
  const value = website?.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** "www.platzi.com": the address without scheme or trailing slash. */
export function websiteLabel(website: string): string {
  return website.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

// ── Estado ──────────────────────────────────────────────────────────────────

/** Badge variant per estado; the label always carries the meaning. */
export const CLIENTE_ESTADO_BADGE: Record<ClienteEstado, "success" | "secondary" | "warning"> = {
  activo: "success",
  en_curso: "secondary",
  en_pausa: "warning",
  terminado: "success",
};

// ── Contacts (the `contact_people` list is saved whole) ─────────────────────

export type ContactoDraft = { name: string; role: string; email: string; phone: string; isPrimary: boolean };

export const EMPTY_CONTACTO_DRAFT: ContactoDraft = { name: "", role: "", email: "", phone: "", isPrimary: false };

export function contactoToDraft(person: ClienteContactoPrincipal): ContactoDraft {
  return {
    name: person.name,
    role: person.role ?? "",
    email: person.email ?? "",
    phone: person.phone ?? "",
    isPrimary: person.isPrimary,
  };
}

function blankToNull(value: string): string | null {
  const text = value.trim();
  return text ? text : null;
}

function toInput(person: ClienteContactoPrincipal): ContactPersonInput {
  return {
    id: person.id,
    name: person.name,
    role: person.role,
    phone: person.phone,
    email: person.email,
    isPrimary: person.isPrimary,
  };
}

/** Principal contacts first, then the rest in their order. */
export function sortContactos(contacts: readonly ClienteContactoPrincipal[]): ClienteContactoPrincipal[] {
  return [...contacts].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
}

/** The whole list after adding (`id` null) or editing a contact; a principal contact makes the others secondary. */
export function contactosAfterSave(
  contacts: readonly ClienteContactoPrincipal[],
  id: string | null,
  draft: ContactoDraft,
): ContactPersonInput[] {
  const saved: ContactPersonInput = {
    ...(id ? { id } : {}),
    name: draft.name.trim(),
    role: blankToNull(draft.role),
    phone: blankToNull(draft.phone),
    email: blankToNull(draft.email),
    isPrimary: draft.isPrimary,
  };
  const others = contacts.filter((c) => c.id !== id).map(toInput);
  const list = id
    ? contacts.map((c) => (c.id === id ? saved : toInput(c)))
    : [...others, saved];
  return draft.isPrimary ? list.map((p) => ({ ...p, isPrimary: p === saved })) : list;
}

/** The whole list without one contact. */
export function contactosAfterRemove(contacts: readonly ClienteContactoPrincipal[], id: string): ContactPersonInput[] {
  return contacts.filter((c) => c.id !== id).map(toInput);
}

/** The whole list with one contact as the only principal. */
export function contactosAfterMakePrimary(contacts: readonly ClienteContactoPrincipal[], id: string): ContactPersonInput[] {
  return contacts.map((c) => ({ ...toInput(c), isPrimary: c.id === id }));
}

export function contactoDraftError(draft: ContactoDraft): string | null {
  if (!draft.name.trim()) return "El nombre es obligatorio.";
  const email = draft.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "El correo no es válido.";
  return null;
}
