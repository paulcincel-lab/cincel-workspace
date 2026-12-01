import { notFound, redirect } from "next/navigation";

import { ProjectsPortfolio } from "@/components/proyectos/ProjectsPortfolio";
import { canManageProspects, resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { loadProyectosPage } from "@/lib/loaders/proyectos";
import { loadPortfolioTrend, loadProspectos, loadProyectosCounts, loadTerminados } from "@/lib/loaders/proyectos-v2";
import { NUEVO_PROYECTO_V2_ENABLED, PROSPECTOS_ENABLED, PROYECTOS_SECCIONES_ENABLED } from "@/lib/proyectos-v2/flags";
import { PROSPECTOS_LOAD_FILTERS } from "@/lib/proyectos-v2/prospectos";
import { Hydrate } from "@/lib/query/hydrate";
import {
  proyectosCountsOptions,
  proyectosPageOptions,
  proyectosTrendOptions,
  prospectosOptions,
  terminadosOptions,
} from "@/lib/query/options/proyectos";
import { getQueryClient, prefetch } from "@/lib/query/server";

/**
 * `/proyectos` (FE §3.5): the three-style portfolio. One page-data read,
 * `qk.proyectos.list()`, prefetched here through its loader and hydrated, so
 * the first render makes no client call. `?q=` and `?nuevo=1` are client
 * state over the loaded rows. The `(staff)` layout mounts `AppShell` around it.
 */
export default async function ProyectosPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
} = {}) {
  // `?nuevo=1` goes to the Nuevo proyecto page when it is on.
  if (NUEVO_PROYECTO_V2_ENABLED && (await searchParams)?.nuevo === "1") redirect("/proyectos/nuevo");
  const user = await requireCapabilityUser();
  if (!resolveProjectsCapabilities(user).canViewProjects) notFound();

  const qc = getQueryClient();
  // `?seccion=terminados` opens with its first page in the HTML (the same key the tab's hover prefetch warms).
  const terminadosFilters = { q: "", responsable: null, incluirCancelados: false };
  const seccion = PROYECTOS_SECCIONES_ENABLED ? (await searchParams)?.seccion : undefined;
  const wantsTerminados = seccion === "terminados";
  // `?seccion=prospectos` too, only for who can manage prospects (the loader returns nothing for anyone else).
  const wantsProspectos = PROSPECTOS_ENABLED && seccion === "prospectos" && canManageProspects(user);
  await Promise.all([
    prefetch(qc, proyectosPageOptions(), () => loadProyectosPage(user)),
    // The section tabs and the trend card: their own cached queries, read in the same render.
    ...(PROYECTOS_SECCIONES_ENABLED
      ? [
          prefetch(qc, proyectosCountsOptions(), () => loadProyectosCounts(user)),
          prefetch(qc, proyectosTrendOptions(), () => loadPortfolioTrend(user)),
        ]
      : []),
    ...(wantsProspectos
      ? [prefetch(qc, prospectosOptions(PROSPECTOS_LOAD_FILTERS), () => loadProspectos(user, PROSPECTOS_LOAD_FILTERS))]
      : []),
    ...(wantsTerminados ? [prefetch(qc, terminadosOptions(terminadosFilters), () => loadTerminados(user, terminadosFilters))] : []),
  ]);

  return (
    <Hydrate qc={qc}>
      <ProjectsPortfolio />
    </Hydrate>
  );
}
