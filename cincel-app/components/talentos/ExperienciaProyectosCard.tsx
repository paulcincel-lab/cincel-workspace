"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Flag } from "lucide-react";

import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/shadcn/sheet";
import { ProjectThumb } from "@/components/widgets/ProjectThumb";
import { formatProjectRange } from "@/lib/clientes-v2/ficha-format";
import { EXPERIENCIA_PREVIEW, EXPERIENCIA_STATUS_LABEL } from "@/lib/personas-v2/experiencia";
import {
  PERSONA_PROJECT_ROLE_LABEL,
  type PersonaExperienciaData,
  type PersonaExperienciaItem,
} from "@/lib/types/talentos-v2";

/**
 * Proyectos realizados en Cincel (#1284, slide 12 item 5): a timeline of the
 * last 4 projects the person was responsable, coordinador or member of (cover,
 * name, role, dates, status) and "Ver todos los proyectos", which opens the
 * full list in a drawer. Plain shadcn; every color comes from the theme.
 */
export type ExperienciaProyectosCardProps = {
  data: PersonaExperienciaData;
  className?: string;
};

const STATUS_BADGE: Record<PersonaExperienciaItem["status"], "success" | "secondary" | "warning" | "destructive"> = {
  activo: "secondary",
  pausado: "warning",
  completado: "success",
  cancelado: "destructive",
};

function ExperienciaItem({ item, timeline }: { item: PersonaExperienciaItem; timeline: boolean }) {
  return (
    <li data-slot="experiencia-item" className="relative flex min-w-0 items-center gap-3">
      {timeline ? (
        <span aria-hidden="true" className="relative z-10 size-2.5 shrink-0 rounded-full border-2 border-primary bg-card" />
      ) : null}
      <ProjectThumb name={item.name} src={item.coverUrl} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Link href={`/proyectos/${item.projectId}`} title={item.name} className="truncate text-sm font-medium underline-offset-3 hover:underline">
          {item.name}
        </Link>
        <span className="truncate text-xs text-muted-foreground">{PERSONA_PROJECT_ROLE_LABEL[item.role]}</span>
        <span className="truncate text-xs text-muted-foreground tabular-nums">{formatProjectRange(item.startDate, item.endDate)}</span>
      </div>
      <Badge variant={STATUS_BADGE[item.status]}>{EXPERIENCIA_STATUS_LABEL[item.status]}</Badge>
    </li>
  );
}

export function ExperienciaProyectosCard({ data, className }: ExperienciaProyectosCardProps) {
  const [open, setOpen] = useState(false);
  const shown = data.items.slice(0, EXPERIENCIA_PREVIEW);
  const hasMore = data.total > shown.length;

  return (
    <Card data-slot="experiencia-proyectos-card" className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Flag aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          Experiencia en proyectos en Cincel
        </CardTitle>
        <CardDescription>Línea de tiempo de participación</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no participa en proyectos.</p>
        ) : (
          <ol aria-label="Proyectos de la persona" className="relative flex flex-col gap-4">
            {shown.length > 1 ? (
              <span aria-hidden="true" className="absolute top-3 bottom-3 left-[4.5px] w-px bg-border" />
            ) : null}
            {shown.map((item) => (
              <ExperienciaItem key={item.projectId} item={item} timeline />
            ))}
          </ol>
        )}
        {hasMore ? (
          <Button variant="link" className="self-start" onClick={() => setOpen(true)}>
            Ver todos los proyectos
            <ArrowRight aria-hidden="true" data-icon="inline-end" />
          </Button>
        ) : null}
      </CardContent>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Proyectos realizados en Cincel</SheetTitle>
            <SheetDescription>
              {data.total === 1 ? "1 proyecto, del más reciente al más antiguo." : `${data.total} proyectos, del más reciente al más antiguo.`}
            </SheetDescription>
          </SheetHeader>
          <ul aria-label="Todos los proyectos" className="flex flex-col gap-4 px-4 pb-4">
            {data.items.map((item) => (
              <ExperienciaItem key={item.projectId} item={item} timeline={false} />
            ))}
          </ul>
        </SheetContent>
      </Sheet>
    </Card>
  );
}
