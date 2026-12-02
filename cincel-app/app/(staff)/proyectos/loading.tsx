"use client";

import { usePathname } from "next/navigation";

import { RouteLoading } from "@/components/shell/RouteLoading";
import { ProjectsListSkeleton } from "@/components/widgets/route-skeletons";

/**
 * /proyectos loading state: one skeleton of the list (header, section tabs,
 * KPI tiles, filters and table). The project pages below `/proyectos/<id>`
 * keep the route-group skeleton.
 */
export default function ProyectosLoading() {
  const pathname = usePathname();
  if (pathname !== "/proyectos") return <RouteLoading />;
  return <ProjectsListSkeleton />;
}
