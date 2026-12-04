"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, type ReactNode } from "react";
import { ChevronLeft, Ellipsis } from "lucide-react";

import {
  MOBILE_PROJECT_SECTIONS,
  ProjectSectionNav,
  projectSectionLinks,
} from "@/components/proyectos/ProjectSectionNav";
import { Badge } from "@/components/ui/shadcn/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/shadcn/breadcrumb";
import { sectionHref, sectionOfStatus } from "@/lib/proyectos-v2/sections";
import { PROJECT_SECTION_LABEL } from "@/lib/types/proyectos-v2";
import { headerSubtitle, projectStatusBadge } from "@/lib/proyectos/resumen-v2";
import { buttonVariants } from "@/components/ui/shadcn/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/shadcn/dropdown-menu";
import { PROJECT_DELETE_LABEL } from "@/components/proyectos/project-delete-copy";
import { useDeleteProject } from "@/components/proyectos/use-delete-project";
import { resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { selectAuthenticatedUser, useSessionStore } from "@/lib/stores/session-store";
import type { ProjectStatus, StaffRef, WorkflowRef } from "@/lib/types/core";
import type { ProjectRef } from "@/lib/types/redesign";
import { cn } from "@/lib/utils";

export type ProjectTabsProps = {
  /**
   * The project; the optional `clientName` and `endDate` feed the subtitle
   * "{client} · Entrega final: {fecha}" (each part is left out when absent).
   */
  project: ProjectRef & {
    etapa: WorkflowRef | null;
    projectType?: string | null;
    addressCity?: string | null;
    manager?: StaffRef | null;
    clientName?: string | null;
    endDate?: string | null;
    /** Shows the status Badge next to the title (the Resumen of the proposal, #1213). */
    status?: ProjectStatus | null;
  };
  active: "resumen" | "cronograma" | "archivos" | "clientes" | "ficha";
  counts: { archivos: number; clientes: number };
  /** `portal.manageAccess`, resolved on the server: shows the Clientes tab. */
  canManagePortal: boolean;
};

/** "Reporte" → the printable Cronograma report. */
export function reportHref(projectId: string): string {
  return `/proyectos/${encodeURIComponent(projectId)}/cronograma/reporte`;
}

/** The header's "Más opciones" menu. */
function ProjectMoreMenu({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Más opciones" className={buttonVariants({ variant: "ghost", size: "icon-lg" })}>
        <Ellipsis aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * "Más opciones" with "Eliminar proyecto" last (#1050), on every width, for
 * `canDeleteProject`. After the delete the page goes back to /proyectos.
 */
function ProjectDeleteMenu({ project, children }: { project: { id: string; name: string }; children: ReactNode }) {
  const router = useRouter();
  const deleteProject = useDeleteProject({ onDeleted: () => router.push("/proyectos") });
  return (
    <>
      <ProjectMoreMenu>
        {children}
        <DropdownMenuSeparator className="md:hidden" />
        <DropdownMenuItem variant="destructive" onClick={() => deleteProject.request({ id: project.id, name: project.name })}>
          {PROJECT_DELETE_LABEL}
        </DropdownMenuItem>
      </ProjectMoreMenu>
      {deleteProject.dialog}
    </>
  );
}

/**
 * Project header + tabs, shared by every project tab: breadcrumb
 * "Proyectos › {section} › {project}", the name, the
 * subtitle "{client} · Entrega final: {fecha}" with the status Badge, then the tabs
 * (extends `ProjectSectionNav`): Resumen, Cronograma, Archivos,
 * Clientes (only with `portal.manageAccess`) and Ficha. On phones (frame
 * `MovilProyecto`) the breadcrumb is a back icon, the tabs keep Resumen ·
 * Archivos and the rest (plus "Reporte") move to "Más opciones".
 */
export function ProjectTabs({ project, active, counts, canManagePortal }: ProjectTabsProps) {
  // The proposal's header (#1213): the status Badge and "Cliente · Entrega final: <fecha>".
  const statusBadge = projectStatusBadge(project.status);
  const subtitle = headerSubtitle(project);
  const user = useSessionStore(selectAuthenticatedUser);
  const backHref = "/proyectos";
  // The breadcrumb's section link goes back to the Proyectos section the project lives in.
  const section = sectionOfStatus(project.status);
  const moreLinks = projectSectionLinks(project.id, { showClientes: canManagePortal }).filter(
    (link) => !MOBILE_PROJECT_SECTIONS.includes(link.section)
  );
  // "Eliminar proyecto" (#1050): with it the menu shows on every width; the other entries stay phone-only.
  const canDeleteProject = useMemo(() => (user ? resolveProjectsCapabilities(user).canDeleteProject : false), [user]);
  const phoneOnly = canDeleteProject ? "md:hidden" : undefined;
  const menuItems = (
    <>
      {moreLinks.map((link) => (
        <DropdownMenuItem key={link.section} className={phoneOnly} render={<Link href={link.href} />}>
          {link.label}
        </DropdownMenuItem>
      ))}
      <DropdownMenuItem className={phoneOnly} render={<Link href={reportHref(project.id)} />}>
        Reporte
      </DropdownMenuItem>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3">
        <Breadcrumb aria-label="Ruta del proyecto" className="hidden md:block">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link href={backHref} />}>Proyectos</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink render={<Link href={sectionHref(backHref, section)} />}>
                {PROJECT_SECTION_LABEL[section]}
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{project.name}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <div className="flex flex-wrap items-center gap-3 md:gap-4">
          <Link
            aria-label="Volver a proyectos"
            href={sectionHref(backHref, section)}
            className={cn(buttonVariants({ variant: "ghost", size: "icon-lg" }), "md:hidden")}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-3">
              <h1 className="truncate text-[22px] font-semibold tracking-[-0.02em] text-foreground md:text-[32px]">
                {project.name}
              </h1>
              {statusBadge ? (
                <Badge variant={statusBadge.variant}>
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
                  {statusBadge.label}
                </Badge>
              ) : null}
            </div>
            {subtitle ? <p className="text-[15px] text-muted-foreground">{subtitle}</p> : null}
          </div>
          {canDeleteProject ? (
            <ProjectDeleteMenu project={project}>{menuItems}</ProjectDeleteMenu>
          ) : (
            <div className="md:hidden">
              <ProjectMoreMenu>{menuItems}</ProjectMoreMenu>
            </div>
          )}
        </div>
      </header>

      <ProjectSectionNav
        projectId={project.id}
        active={active}
        counts={counts}
        showClientes={canManagePortal}
      />
    </div>
  );
}
