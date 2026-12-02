"use client";

import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSuspenseQuery } from "@tanstack/react-query";

import { ProjectsListView } from "@/components/proyectos/ProjectsListView";
import { ProjectsSections } from "@/components/proyectos/ProjectsSections";
import { ProspectosSection } from "@/components/proyectos/ProspectosSection";
import { resolveProspectsCapabilities } from "@/lib/auth/permissions";
import { SECCION_PARAM, parseSection } from "@/lib/proyectos-v2/sections";
import { selectAuthenticatedUser, useSessionStore } from "@/lib/stores/session-store";
import { proyectosPageOptions } from "@/lib/query/options/proyectos";

/**
 * /proyectos, one experience (no Estilos): the section tabs, then
 * `ProjectsListView` (En proceso, Terminados) or `ProspectosSection`. The
 * list reads `qk.proyectos.list()` (prefetched by the page), so the first
 * render makes no client call. "Nuevo proyecto" goes to the Nuevo proyecto
 * page (`/proyectos/nuevo`).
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
      {section === "en_proceso" || section === "terminados" ? (
        <ProjectsListView section={section} onNewProject={openNewProject} />
      ) : null}
      {canSeeProspectos && section === "prospectos" ? <ProspectosSection /> : null}
    </>
  );
}
