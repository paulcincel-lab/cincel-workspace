"use client";

import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSuspenseQuery } from "@tanstack/react-query";

import { PageStyleLayout } from "@/components/widgets/PageStyleLayout";
import { ProjectsAnaliticoLayout } from "@/components/widgets/ProjectsAnaliticoLayout";
import { ProjectsEsencialLayout } from "@/components/widgets/ProjectsEsencialLayout";
import { ProjectsVisualLayout } from "@/components/widgets/ProjectsVisualLayout";
import { ProjectsSections } from "@/components/proyectos/ProjectsSections";
import { ProyectosTerminados } from "@/components/proyectos/ProyectosTerminados";
import { ProspectosSection } from "@/components/proyectos/ProspectosSection";
import { resolveProspectsCapabilities } from "@/lib/auth/permissions";
import { SECCION_PARAM, parseSection } from "@/lib/proyectos-v2/sections";
import { selectAuthenticatedUser, useSessionStore } from "@/lib/stores/session-store";
import { proyectosPageOptions } from "@/lib/query/options/proyectos";

/**
 * /proyectos in three styles: the Estilo picks the whole layout (ADR 0004,
 * `PageStyleLayout`). Visual is `ProjectsVisualLayout` (#992: etapa summary,
 * attention cards, portfolio board and delivery timeline), Esencial is
 * `ProjectsEsencialLayout` (#993) and Analítico is `ProjectsAnaliticoLayout`
 * (#994: KPI strip, filter card and the portfolio grouped by etapa). Every
 * layout reads `qk.proyectos.list()` (prefetched by the page), so the first
 * render makes no client call. "Nuevo proyecto" (any layout) goes to the
 * Nuevo proyecto page (`/proyectos/nuevo`).
 */
export function ProjectsPortfolio() {
  const { data } = useSuspenseQuery(proyectosPageOptions());

  const router = useRouter();
  const searchParams = useSearchParams();

  // Section tabs: `?seccion=`; Prospectos only for who can manage them.
  const user = useSessionStore(selectAuthenticatedUser);
  const canSeeProspectos = useMemo(() => (user ? resolveProspectsCapabilities(user).canManageProspects : false), [user]);
  const section = parseSection(searchParams?.get(SECCION_PARAM), canSeeProspectos);

  function openNewProject() {
    router.push("/proyectos/nuevo");
  }

  return (
    <>
      <ProjectsSections
        section={section}
        canSeeProspectos={canSeeProspectos}
        pausedCount={data.projects.filter((p) => p.status === "pausado").length}
      />
      {section === "en_proceso" ? (
        <PageStyleLayout
          visual={() => <ProjectsVisualLayout onNewProject={openNewProject} />}
          esencial={() => <ProjectsEsencialLayout onNewProject={openNewProject} />}
          analitico={() => <ProjectsAnaliticoLayout onNewProject={openNewProject} />}
        />
      ) : null}
      {section === "terminados" ? <ProyectosTerminados /> : null}
      {canSeeProspectos && section === "prospectos" ? <ProspectosSection /> : null}
    </>
  );
}
