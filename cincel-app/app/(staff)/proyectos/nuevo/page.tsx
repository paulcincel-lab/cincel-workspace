import { notFound } from "next/navigation";

import { NuevoProyectoWizard } from "@/components/proyectos/NuevoProyectoWizard";
import { PageHeader } from "@/components/widgets/PageHeader";
import { canSeeAdminData, resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { loadCatalogContacts, loadCatalogStaff } from "@/lib/loaders/catalog";
import { loadProjectCreateStartOptions } from "@/lib/loaders/proyectos";
import { Hydrate } from "@/lib/query/hydrate";
import { catalogOptions } from "@/lib/query/options/catalog";
import { projectCreateStartOptions } from "@/lib/query/options/proyectos";
import { getQueryClient, prefetch } from "@/lib/query/server";

/**
 * `/proyectos/nuevo` (#1217, plan P8): the Nuevo proyecto wizard. The catalog it reads, `qk.proyectos.createStart()`, the clients
 * and the staff, is prefetched through its loaders and hydrated.
 */
export default async function NuevoProyectoPage() {
  const user = await requireCapabilityUser();
  const caps = resolveProjectsCapabilities(user);
  if (!caps.canViewProjects || !caps.canCreateProject) notFound();

  const qc = getQueryClient();
  await Promise.all([
    prefetch(qc, projectCreateStartOptions(), () => loadProjectCreateStartOptions(user)),
    prefetch(qc, catalogOptions.contacts("cliente"), () => loadCatalogContacts(user, { type: "cliente" })),
    prefetch(qc, catalogOptions.staff(), () => loadCatalogStaff(user)),
  ]);

  return (
    <Hydrate qc={qc}>
      <PageHeader
        title="Nuevo proyecto"
        description="Cuatro pasos: información general, alcance y etapas, equipo y confirmación."
        breadcrumb={[{ label: "Proyectos", href: "/proyectos" }, { label: "Nuevo proyecto" }]}
        estilo={false}
      />
      <NuevoProyectoWizard canSeeAdminData={canSeeAdminData(user)} />
    </Hydrate>
  );
}
