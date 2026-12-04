"use client";

import { useRef, type ReactNode } from "react";
import { CheckCircle2, FolderKanban, FolderOpen, Hourglass, PauseCircle } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { KpiRow, type KpiTileProps } from "@/components/v2/layout/KpiRow";
import { SectionTabs, type SectionTabItem } from "@/components/widgets/SectionTabs";
import { TrendCard } from "@/components/widgets/TrendCard";
import {
  formatTrendPct,
  sectionHref,
  sectionOfHref,
  trendRangeLabel,
} from "@/lib/proyectos-v2/sections";
import { prospectosOptions, proyectosCountsOptions, proyectosTrendOptions, terminadosOptions } from "@/lib/query/options/proyectos";
import {
  PROJECT_SECTION_LABEL,
  type ProjectSection,
  type ProspectosFilters,
  type TerminadosFilters,
} from "@/lib/types/proyectos-v2";

export const SECTIONS_TABS_LABEL = "Secciones de proyectos";
export const KPI_TOTAL_LABEL = "Proyectos totales";
export const KPI_PAUSED_LABEL = "En pausa";
export const TREND_LABEL = "Avance general del portafolio";

/** The filters a section opens with: the hover prefetch warms exactly the key its view reads first. */
const DEFAULT_PROSPECTOS_FILTERS: ProspectosFilters = { q: "", stage: null };
const DEFAULT_TERMINADOS_FILTERS: TerminadosFilters = { q: "", responsable: null, incluirCancelados: false };

const TAB_ICON = {
  prospectos: Hourglass,
  en_proceso: FolderOpen,
  terminados: CheckCircle2,
} as const;

export type ProjectsSectionsProps = {
  section: ProjectSection;
  /** The viewer has `canManageProspects`. */
  canSeeProspectos: boolean;
  /** Projects en pausa in the loaded list (the fourth tile). */
  pausedCount: number;
};

/**
 * The block above the Estilo layouts (P1): the section tabs (Prospectos when
 * allowed, En proceso, Terminados, each with its count, `?seccion=`), the KPI
 * tiles (En proceso only: Prospectos and Terminados bring their own single row) and the "Avance general del portafolio" trend. Counts and trend are
 * their own cached queries, prefetched by the page; hovering or focusing the
 * Prospectos and Terminados tabs prefetches those sections' queries so the
 * switch is instant. Estilo is not in any key: switching it never refetches.
 */
export function ProjectsSections({ section, canSeeProspectos, pausedCount }: ProjectsSectionsProps): ReactNode {
  const pathname = usePathname() ?? "/proyectos";
  const router = useRouter();
  const qc = useQueryClient();
  const { data: counts } = useSuspenseQuery(proyectosCountsOptions());
  const { data: trend } = useSuspenseQuery(proyectosTrendOptions());
  const prefetched = useRef(new Set<ProjectSection>());

  const showProspectos = canSeeProspectos;
  const ids: ProjectSection[] = showProspectos ? ["prospectos", "en_proceso", "terminados"] : ["en_proceso", "terminados"];
  const items: SectionTabItem[] = ids.map((id) => ({
    id,
    label: PROJECT_SECTION_LABEL[id],
    href: sectionHref(pathname, id),
    icon: TAB_ICON[id],
    count: counts[id],
  }));

  function prefetchSection(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    const next = sectionOfHref(target.closest("a")?.getAttribute("href"));
    if (next === "en_proceso" || next === section || prefetched.current.has(next)) return;
    prefetched.current.add(next);
    if (next === "terminados") void qc.prefetchQuery(terminadosOptions(DEFAULT_TERMINADOS_FILTERS));
    else if (showProspectos) void qc.prefetchQuery(prospectosOptions(DEFAULT_PROSPECTOS_FILTERS));
  }

  function select(next: ProjectSection) {
    if (next !== section) router.push(sectionHref(pathname, next), { scroll: false });
  }

  const showTrend = section === "en_proceso" && trend.total !== null && trend.points.length > 0;
  const total = counts.en_proceso + counts.terminados;
  const tiles: KpiTileProps[] = [
    { id: "total", size: "lg", label: KPI_TOTAL_LABEL, value: total, icon: FolderKanban },
    {
      id: "en_proceso",
      size: "lg",
      label: PROJECT_SECTION_LABEL.en_proceso,
      value: counts.en_proceso,
      icon: TAB_ICON.en_proceso,
      pressed: section === "en_proceso",
      onToggle: () => select("en_proceso"),
    },
    {
      id: "terminados",
      size: "lg",
      label: PROJECT_SECTION_LABEL.terminados,
      value: counts.terminados,
      icon: TAB_ICON.terminados,
      pressed: section === "terminados",
      onToggle: () => select("terminados"),
    },
    { id: "pausa", size: "lg", label: KPI_PAUSED_LABEL, value: pausedCount, icon: PauseCircle },
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4" data-slot="projects-sections">
      <div onMouseOver={(event) => prefetchSection(event.target)} onFocusCapture={(event) => prefetchSection(event.target)}>
        <SectionTabs items={items} current={section} countStyle="pill" ariaLabel={SECTIONS_TABS_LABEL} />
      </div>
      {section === "en_proceso" ? (
        showTrend ? (
          <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]" data-slot="projects-kpi-trend">
            <KpiRow tiles={tiles} spacing="widget" />
            <TrendCard
              label={TREND_LABEL}
              value={formatTrendPct(trend.total as number)}
              changePct={trend.changePct}
              points={trend.points}
              rangeLabel={trendRangeLabel(trend)}
            />
          </div>
        ) : (
          <KpiRow tiles={tiles} spacing="widget" />
        )
      ) : null}
    </div>
  );
}
