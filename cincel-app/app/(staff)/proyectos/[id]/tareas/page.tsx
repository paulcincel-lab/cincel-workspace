import { redirect } from "next/navigation";

import { projectTareasRedirectHref } from "@/lib/proyectos/tareas-redirect";

/**
 * `/proyectos/[id]/tareas`: the project has no Tareas tab; its tasks are on the main Tareas page filtered by the
 * project. Old links and bookmarks land on `/tareas?proyecto=<id>`, with the old `estado`, `responsable` and `q`
 * mapped to the equivalent filters.
 */
export default async function ProjectTareasRedirectPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const href = projectTareasRedirectHref(id, (await searchParams) ?? {});
  redirect(href);
}
