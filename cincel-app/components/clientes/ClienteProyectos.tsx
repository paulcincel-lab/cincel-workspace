"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";

import { Badge } from "@/components/ui/shadcn/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/shadcn/table";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import { RowActionsMenu } from "@/components/widgets/RowActionsMenu";
import {
  CLIENTE_ESTADO_BADGE,
  clienteFichaHref,
  formatFichaDate,
  formatProjectRange,
  formatSurface,
  projectsCountLabel,
} from "@/lib/clientes-v2/ficha-format";
import { CLIENTE_ESTADO_LABEL, type ClienteProyecto } from "@/lib/types/clientes-v2";
import { cn } from "@/lib/utils";

/**
 * Projects of a client (#1275): the "Proyectos con <cliente>" card of the
 * Resumen (the first few, photos, estado and dates, "Ver todos los proyectos")
 * and the table of the Proyectos tab (all of them). Rows open the project.
 */

/** Projects shown in the Resumen card. */
export const RESUMEN_PROJECTS_LIMIT = 3;

function EstadoBadge({ estado }: { estado: ClienteProyecto["estado"] }) {
  return <Badge variant={CLIENTE_ESTADO_BADGE[estado]}>{CLIENTE_ESTADO_LABEL[estado]}</Badge>;
}

function useProjectActions(project: ClienteProyecto) {
  const router = useRouter();
  return [
    { id: "open", label: "Ver proyecto", onSelect: () => router.push(`/proyectos/${project.id}`) },
    { id: "ficha", label: "Ver ficha del proyecto", onSelect: () => router.push(`/proyectos/${project.id}/ficha`) },
  ];
}

function ProjectActions({ project }: { project: ClienteProyecto }) {
  return <RowActionsMenu rowLabel={project.name} actions={useProjectActions(project)} />;
}

function scopeLine(project: ClienteProyecto): string {
  return [project.scope, formatSurface(project.surfaceM2)].filter(Boolean).join(" | ");
}

export function ClienteProyectosCard({
  clientId,
  name,
  projects,
  className,
}: {
  clientId: string;
  name: string;
  projects: ClienteProyecto[];
  className?: string;
}) {
  const shown = projects.slice(0, RESUMEN_PROJECTS_LIMIT);
  return (
    <Card data-slot="cliente-proyectos-card" className={className}>
      <CardHeader>
        <CardTitle>
          <h2>{`Proyectos con ${name}`}</h2>
        </CardTitle>
        <CardAction>
          <Badge variant="outline">{projectsCountLabel(projects.length)}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Este cliente todavía no tiene proyectos.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((project) => (
              <li key={project.id} className="group/row flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <ProjectThumb name={project.name} src={project.coverUrl} />
                <div className="min-w-0 flex-1">
                  <Link href={`/proyectos/${project.id}`} className="block truncate text-sm font-semibold hover:underline">
                    {project.name}
                  </Link>
                  <span className="block truncate text-xs text-muted-foreground">{scopeLine(project) || "—"}</span>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <EstadoBadge estado={project.estado} />
                  <span className="text-xs text-muted-foreground">{formatProjectRange(project.startDate, project.endDate)}</span>
                </div>
                <ProjectActions project={project} />
              </li>
            ))}
          </ul>
        )}
        {projects.length > 0 ? (
          <Link
            href={clienteFichaHref(clientId, "proyectos")}
            className="inline-flex items-center gap-1 self-start text-sm font-medium text-primary hover:underline"
          >
            Ver todos los proyectos
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** The Proyectos tab: every project of the client in a table that scrolls inside its box at 390 px. */
export function ClienteProyectos({ name, projects, className }: { name: string; projects: ClienteProyecto[]; className?: string }) {
  return (
    <Card data-slot="cliente-proyectos" className={cn(className)}>
      <CardHeader>
        <CardTitle>
          <h2>{`Proyectos con ${name}`}</h2>
        </CardTitle>
        <CardAction>
          <Badge variant="outline">{projectsCountLabel(projects.length)}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent>
        {projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">Este cliente todavía no tiene proyectos.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Proyecto</TableHead>
                <TableHead>Alcance</TableHead>
                <TableHead>Superficie</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Inicio</TableHead>
                <TableHead>Entrega</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">Acciones</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projects.map((project) => (
                <TableRow key={project.id} className="group/row">
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <ProjectThumb name={project.name} src={project.coverUrl} />
                      <Link href={`/proyectos/${project.id}`} className="font-medium hover:underline">
                        {project.name}
                      </Link>
                    </div>
                  </TableCell>
                  <TableCell>{project.scope ?? "—"}</TableCell>
                  <TableCell className="tabular-nums">{formatSurface(project.surfaceM2) ?? "—"}</TableCell>
                  <TableCell>
                    <EstadoBadge estado={project.estado} />
                  </TableCell>
                  <TableCell>{formatFichaDate(project.startDate)}</TableCell>
                  <TableCell>{formatFichaDate(project.endDate)}</TableCell>
                  <TableCell>
                    <ProjectActions project={project} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
