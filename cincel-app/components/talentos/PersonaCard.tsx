"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { Card } from "@/components/ui/shadcn/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/shadcn/dropdown-menu";
import { Progress } from "@/components/ui/shadcn/progress";
import { AvatarCircle } from "@/components/v2/status/PersonAvatar";
import { cuttoLinks } from "@/lib/integrations/cutto-links";
import { personaHref, personaTareasHref } from "@/lib/personas-v2/url";
import { cargaLabel, cargaText, projectsText } from "@/lib/personas-v2/view";
import type { PersonaCardData } from "@/lib/types/talentos-v2";

/**
 * A person card of the Personas overview (slide 11): photo or initials, name
 * (the link to the profile; the whole card opens it), puesto, área chip, the
 * ⋯ menu (Ver perfil, Ver tareas, Correo, Abrir chat en Cutto) and the footer
 * with "N proyectos" and the carga with its accessible label. A person on
 * vacation today says so next to the área.
 */
export type PersonaCardProps = {
  person: PersonaCardData;
  className?: string;
};

export const VACACIONES_BADGE = "En vacaciones";

/** The ⋯ menu of a person, shared by the cards and the list rows. */
export function PersonaMenu({ person }: { person: PersonaCardData }): ReactNode {
  const chat = person.email ? cuttoLinks.personChatUrl(person.email) : null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" className="relative z-10" aria-label={`Acciones de ${person.name}`} />}
      >
        <MoreHorizontal aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem render={<Link href={personaHref(person.id)} />}>Ver perfil</DropdownMenuItem>
        <DropdownMenuItem render={<Link href={personaTareasHref(person.id)} />}>Ver tareas</DropdownMenuItem>
        {person.email ? <DropdownMenuItem render={<a href={`mailto:${person.email}`} />}>Correo</DropdownMenuItem> : null}
        {chat ? (
          <DropdownMenuItem render={<a href={chat} target="_blank" rel="noopener noreferrer" />}>
            Abrir chat en Cutto
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function PersonaCard({ person, className }: PersonaCardProps): ReactNode {
  const label = cargaLabel(person);
  return (
    <Card data-slot="persona-card" className={`relative gap-3 ${className ?? ""}`.trim()}>
      <div className="flex items-start justify-between gap-2 px-4">
        <div className="flex min-w-0 items-center gap-3">
          <AvatarCircle name={person.name} imageSrc={person.photoUrl ?? undefined} size="lg" />
          <div className="min-w-0">
            <Link
              href={personaHref(person.id)}
              title={person.name}
              className="block truncate font-medium after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              {person.name}
            </Link>
            {person.puesto ? (
              <div className="truncate text-xs text-muted-foreground" title={person.puesto}>
                {person.puesto}
              </div>
            ) : null}
          </div>
        </div>
        <PersonaMenu person={person} />
      </div>
      {person.area || person.onVacation ? (
        <div className="flex flex-wrap gap-1.5 px-4">
          {person.area ? <Badge variant="secondary">{person.area}</Badge> : null}
          {person.onVacation ? <Badge variant="outline">{VACACIONES_BADGE}</Badge> : null}
        </div>
      ) : null}
      <div className="mt-auto flex items-center justify-between gap-3 border-t px-4 pt-3 text-xs">
        <span className="tabular-nums">{projectsText(person.activeProjects)}</span>
        {label && person.loadPct !== null ? (
          <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
            <Progress value={Math.min(100, Math.max(0, person.loadPct))} aria-label={label} className="max-w-24 min-w-12 flex-1" />
            <span className="w-10 shrink-0 text-right font-mono tabular-nums">{cargaText(person.loadPct)}</span>
          </span>
        ) : null}
      </div>
    </Card>
  );
}
