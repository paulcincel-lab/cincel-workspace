"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { ProjectTable, type ProjectTableColumn } from "@/components/proyectos/ProjectTable";
import { VACACIONES_BADGE } from "@/components/talentos/PersonaCard";
import { Badge } from "@/components/ui/shadcn/badge";
import { Progress } from "@/components/ui/shadcn/progress";
import { AvatarCircle } from "@/components/v2/status/PersonAvatar";
import type { TableRowAction } from "@/components/widgets/table-rows";
import { cuttoLinks } from "@/lib/integrations/cutto-links";
import { personaHref, personaTareasHref } from "@/lib/personas-v2/url";
import { cargaLabel, cargaText, projectsText } from "@/lib/personas-v2/view";
import type { PersonaCardData } from "@/lib/types/talentos-v2";
import { cn } from "@/lib/utils";

/**
 * The list view of the Personas overview (slide 11): a table with the fields
 * of the cards (Persona, Puesto, Área, Proyectos, Carga) and the same ⋯ menu.
 * A click on the row opens the profile; the name is the link for the keyboard.
 */
export type PersonasListProps = {
  people: PersonaCardData[];
  className?: string;
};

export const PERSONAS_TABLE_LABEL = "Personas del equipo";

const DASH = <span className="text-muted-foreground">—</span>;

/** The entries of the ⋯ menu of a row: Ver perfil, Ver tareas, Correo, Abrir chat en Cutto. */
export function personaRowActions(
  person: PersonaCardData,
  go: { push(href: string): void; open(href: string): void },
): TableRowAction[] {
  const actions: TableRowAction[] = [
    { id: "perfil", label: "Ver perfil", onSelect: () => go.push(personaHref(person.id)) },
    { id: "tareas", label: "Ver tareas", onSelect: () => go.push(personaTareasHref(person.id)) },
  ];
  if (person.email) {
    const mail = `mailto:${person.email}`;
    actions.push({ id: "correo", label: "Correo", onSelect: () => go.open(mail) });
    const chat = cuttoLinks.personChatUrl(person.email);
    if (chat) actions.push({ id: "cutto", label: "Abrir chat en Cutto", onSelect: () => go.open(chat) });
  }
  return actions;
}

export function PersonasList({ people, className }: PersonasListProps): ReactNode {
  const router = useRouter();
  const columns: ProjectTableColumn<PersonaCardData>[] = [
    {
      key: "persona",
      header: "Persona",
      className: "min-w-52",
      cell: (row) => (
        <div className="flex min-w-0 items-center gap-3">
          <AvatarCircle name={row.name} imageSrc={row.photoUrl ?? undefined} size="md" decorative />
          <Link href={personaHref(row.id)} title={row.name} className="truncate font-medium underline-offset-3 hover:underline">
            {row.name}
          </Link>
        </div>
      ),
    },
    { key: "puesto", header: "Puesto", cell: (row) => (row.puesto ? <span>{row.puesto}</span> : DASH) },
    {
      key: "area",
      header: "Área",
      cell: (row) => (
        <span className="inline-flex flex-wrap gap-1.5">
          {row.area ? <Badge variant="secondary">{row.area}</Badge> : DASH}
          {row.onVacation ? <Badge variant="outline">{VACACIONES_BADGE}</Badge> : null}
        </span>
      ),
    },
    {
      key: "proyectos",
      header: "Proyectos",
      cell: (row) => <span className="tabular-nums">{projectsText(row.activeProjects)}</span>,
    },
    {
      key: "carga",
      header: "Carga",
      className: "min-w-36",
      cell: (row) => {
        const label = cargaLabel(row);
        if (label === null || row.loadPct === null) return DASH;
        return (
          <span className="flex items-center gap-2">
            <Progress value={Math.min(100, Math.max(0, row.loadPct))} aria-label={label} className="min-w-16 flex-1" />
            <span className="w-10 shrink-0 text-right font-mono tabular-nums">{cargaText(row.loadPct)}</span>
          </span>
        );
      },
    },
  ];
  return (
    <div className={cn(className)}>
      <ProjectTable
        label={PERSONAS_TABLE_LABEL}
        columns={columns}
        rows={people}
        getRowId={(row) => row.id}
        getRowLabel={(row) => row.name}
        rowActions={(row) =>
          personaRowActions(row, {
            push: (href) => router.push(href),
            open: (href) => window.open(href, "_blank", "noopener,noreferrer"),
          })
        }
        onRowClick={(row) => router.push(personaHref(row.id))}
      />
    </div>
  );
}
