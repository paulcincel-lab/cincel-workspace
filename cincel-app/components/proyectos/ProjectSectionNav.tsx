"use client";

import { Archive, CalendarRange, ClipboardList, LayoutDashboard, UserRound, type LucideIcon } from "lucide-react";
import { usePathname } from "next/navigation";

import { SectionTabs } from "@/components/widgets/SectionTabs";
import { resolvePortalCapabilities } from "@/lib/auth/permissions";
import { selectCurrentUser, useSessionStore } from "@/lib/stores/session-store";

export type ProjectSection = "resumen" | "ficha" | "cronograma" | "archivos" | "clientes";

/** Tab counts of the project shell (redesign FE §3.5). */
export type ProjectSectionCounts = { archivos: number; clientes: number };

export type ProjectSectionLink = { section: ProjectSection; label: string; href: string; count?: number };

const SECTION_LABELS: Record<ProjectSection, string> = {
  resumen: "Resumen",
  ficha: "Ficha",
  cronograma: "Cronograma",
  archivos: "Archivos",
  clientes: "Clientes",
};

const SECTION_ICONS: Record<ProjectSection, LucideIcon> = {
  resumen: LayoutDashboard,
  ficha: ClipboardList,
  cronograma: CalendarRange,
  archivos: Archive,
  clientes: UserRound,
};

/** Tabs the project shell keeps on phones (frame `MovilProyecto`); the rest move to the "Más opciones" menu. */
export const MOBILE_PROJECT_SECTIONS: readonly ProjectSection[] = ["resumen", "archivos"];

/**
 * Tabs shown for a project, in order (FE §3.5): Resumen (the project's base URL), Cronograma, Archivos,
 * Clientes and Ficha last, with the counts of Archivos and Clientes. Clientes needs `portal.manageAccess`,
 * the capability the Clientes page and its actions check on the server.
 */
export function projectSectionLinks(
  projectId: string,
  { showClientes = false, counts }: { showClientes?: boolean; counts?: ProjectSectionCounts } = {}
): ProjectSectionLink[] {
  const base = `/proyectos/${encodeURIComponent(projectId)}`;
  const sections: ProjectSection[] = [
    "resumen",
    "cronograma",
    "archivos",
    ...(showClientes ? ["clientes" as const] : []),
    "ficha",
  ];
  return sections.map((section) => {
    const count = section === "archivos" || section === "clientes" ? counts?.[section] : undefined;
    return {
      section,
      label: SECTION_LABELS[section],
      href: section === "resumen" ? base : `${base}/${section}`,
      ...(count !== undefined ? { count } : {}),
    };
  });
}

/**
 * Section of `/proyectos/[id]/<section>/...`; nested pages (e.g. cronograma/reporte) keep their parent tab. The bare
 * project URL is Resumen.
 */
export function activeProjectSection(pathname: string | null): ProjectSection | null {
  const path = pathname ?? "";
  if (/^\/proyectos\/[^/?#]+\/?$/.test(path)) return "resumen";
  const match = /^\/proyectos\/[^/]+\/([^/?#]+)/.exec(path);
  const section = match?.[1];
  return section && section in SECTION_LABELS ? (section as ProjectSection) : null;
}

/** Whether the signed-in staff member has `portal.manageAccess` (re-read when the session store changes). */
function useCanManagePortalAccess(): boolean {
  const user = useSessionStore(selectCurrentUser);
  return user !== null && resolvePortalCapabilities(user).manageAccess;
}

/**
 * The `ProjectTabs` tab row with counts. `showClientes` overrides the capability check (the Clientes page passes what
 * the server resolved); `active` comes from the page, else from the path.
 */
export function ProjectSectionNav({
  projectId,
  showClientes,
  active: activeProp,
  counts,
}: {
  projectId: string;
  showClientes?: boolean;
  active?: ProjectSection;
  counts?: ProjectSectionCounts;
}) {
  const pathname = usePathname();
  const active = activeProp ?? activeProjectSection(pathname);
  const canManagePortalAccess = useCanManagePortalAccess();
  const links = projectSectionLinks(projectId, { showClientes: showClientes ?? canManagePortalAccess, counts });

  return (
    <SectionTabs
      ariaLabel="Secciones del proyecto"
      current={active}
      items={links.map((link) => ({
        id: link.section,
        label: link.label,
        href: link.href,
        icon: SECTION_ICONS[link.section],
        count: link.count,
        hideOnMobile: !MOBILE_PROJECT_SECTIONS.includes(link.section),
      }))}
    />
  );
}
