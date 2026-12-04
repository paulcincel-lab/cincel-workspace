import type { ProjectStatus } from "@/lib/types/core";
import { PROJECT_SECTIONS, type ProjectSection, type PortfolioTrend } from "@/lib/types/proyectos-v2";

/** The URL param of the section tabs: `?seccion=prospectos|en_proceso|terminados`; En proceso leaves it out. */
export const SECCION_PARAM = "seccion";

/** The page header copy while the sections are on. */
export const PROYECTOS_PAGE_DESCRIPTION = "Gestiona el avance, tareas y etapas de todos los proyectos.";

export const DEFAULT_SECTION: ProjectSection = "en_proceso";

/** The section a `?seccion=` names; anything unknown, or Prospectos without access, is En proceso. */
export function parseSection(raw: string | null | undefined, prospectosAllowed: boolean): ProjectSection {
  const section = PROJECT_SECTIONS.find((s) => s === raw);
  if (!section) return DEFAULT_SECTION;
  if (section === "prospectos" && !prospectosAllowed) return DEFAULT_SECTION;
  return section;
}

/** The link of a section tab: shareable, and without the filters of another section. */
export function sectionHref(pathname: string, section: ProjectSection): string {
  return section === DEFAULT_SECTION ? pathname : `${pathname}?${SECCION_PARAM}=${section}`;
}

/** The section a project lives in: Prospectos, Terminados (completed or cancelled) or En proceso. */
export function sectionOfStatus(status: ProjectStatus | null | undefined): ProjectSection {
  if (status === "prospecto") return "prospectos";
  if (status === "completado" || status === "cancelado") return "terminados";
  return DEFAULT_SECTION;
}

/** The section a tab link points at (hover prefetch); En proceso is the bare path. */
export function sectionOfHref(href: string | null | undefined): ProjectSection {
  if (!href) return DEFAULT_SECTION;
  const query = href.split("?")[1] ?? "";
  return parseSection(new URLSearchParams(query).get(SECCION_PARAM), true);
}

/** "$ 12.4 M" or "$ 850 mil": the trend card's value. */
export function formatTrendTotal(total: number): string {
  if (Math.abs(total) >= 1_000_000) {
    return `$ ${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 1 }).format(total / 1_000_000)} M`;
  }
  if (Math.abs(total) >= 1_000) {
    return `$ ${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 }).format(total / 1_000)} mil`;
  }
  return `$ ${new Intl.NumberFormat("es-MX", { maximumFractionDigits: 0 }).format(total)}`;
}

const DAY_MS = 86_400_000;

/** The sparkline's spoken range: "últimos 30 días", from the trend's own dates. */
export function trendRangeLabel(trend: Pick<PortfolioTrend, "from" | "to">): string {
  if (!trend.from || !trend.to) return "período disponible";
  const days = Math.round((Date.parse(trend.to) - Date.parse(trend.from)) / DAY_MS) + 1;
  return Number.isFinite(days) && days > 1 ? `últimos ${days} días` : "período disponible";
}
