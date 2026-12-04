"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  CalendarCheck,
  CalendarDays,
  FileText,
  Info,
  Layers,
  Mail,
  MapPin,
  Phone,
  Ruler,
  UserRound,
  Activity,
  type LucideIcon,
} from "lucide-react";

import { ErrorState } from "@/components/shell/ErrorState";
import { InfoCard, type InfoCardRow } from "@/components/widgets/InfoCard";
import { PhotoCarousel } from "@/components/widgets/PhotoCarousel";
import { TeamCard, type TeamCardMember } from "@/components/widgets/TeamCard";
import { Skeleton } from "@/components/ui/shadcn/skeleton";
import { buttonVariants } from "@/components/ui/shadcn/button";
import { initialsOf } from "@/lib/people/aggregates";
import type { ProjectSummaryInput, TeamLoadCard } from "@/lib/proyectos/project-summary";
import {
  clientFacts,
  infoFacts,
  resumenClientCard,
  resumenInfo,
  resumenTeamLoadLevel,
  type ActivityLine,
  type InfoFactKey,
} from "@/lib/proyectos/resumen-v2";
import { proyectoFotosOptions } from "@/lib/query/options/proyectos";
import { cn } from "@/lib/utils";

/**
 * Proyecto · Resumen v2 cards (#1213): Información general, Cliente, the
 * team card, the Fotos de obra carousel and the three-line Actividad
 * reciente, the cards of the single Resumen (`ProjectResumenView`); the
 * data comes from `lib/proyectos/resumen-v2.ts`.
 */

const INFO_ICON: Record<InfoFactKey, LucideIcon> = {
  tipo: Building2,
  superficie: Ruler,
  alcance: Layers,
  direccion: MapPin,
  inicio: CalendarDays,
  entrega: CalendarCheck,
  responsable: UserRound,
  descripcion: FileText,
};

function EditLink({ href }: { href: string }) {
  return (
    <Link href={href} className={buttonVariants({ variant: "ghost", size: "sm" })}>
      Editar
    </Link>
  );
}

/** "Información general": the key facts, with "Editar" going to the Ficha. */
export function InformacionGeneralCard({ data, className }: { data: ProjectSummaryInput; className?: string }) {
  const facts = infoFacts(resumenInfo(data));
  const rows: InfoCardRow[] =
    facts.length > 0
      ? facts.map((fact) => ({ icon: INFO_ICON[fact.key], term: fact.term, value: fact.value }))
      : [{ term: "Datos", value: <span className="text-muted-foreground">Aún no hay información general</span> }];
  return (
    <InfoCard
      title="Información general"
      icon={Info}
      rows={rows}
      action={<EditLink href={`/proyectos/${encodeURIComponent(data.project.id)}/ficha`} />}
      className={className}
    />
  );
}

/** "Cliente": the company block and its contact rows; nothing without a client or without access to them. */
export function ClienteCard({ data, className }: { data: ProjectSummaryInput; className?: string }): ReactNode {
  const card = resumenClientCard(data);
  if (!card) return null;
  const facts = clientFacts(card);
  const rows: InfoCardRow[] = facts.map((fact) => ({
    icon: fact.key === "correo" ? Mail : fact.key === "telefono" ? Phone : UserRound,
    term: fact.term,
    value: fact.href ? (
      <a href={fact.href} className="underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {fact.value}
      </a>
    ) : (
      fact.value
    ),
  }));
  return (
    <InfoCard
      title="Cliente"
      icon={UserRound}
      header={
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="inline-flex size-10 flex-none items-center justify-center rounded-lg bg-secondary text-sm font-semibold text-secondary-foreground"
          >
            {initialsOf(card.name)}
          </span>
          <span className="min-w-0 truncate text-sm font-semibold text-foreground">{card.name}</span>
        </div>
      }
      rows={rows}
      className={className}
    />
  );
}

/** The Responsable and "Equipo y carga" with the load badge (P10). */
export function ResumenTeamCard({
  data,
  team,
  className,
}: {
  data: ProjectSummaryInput;
  team: TeamLoadCard[];
  className?: string;
}) {
  const { project, teamLoad } = data;
  const level = useMemo(() => resumenTeamLoadLevel(data, team.map((person) => person.id)), [data, team]);
  const roleOf = (id: string): string | null => {
    if (project.coordinator?.id === id) return "Coordinación";
    const member = project.members.find((m) => m.id === id);
    return member?.role?.trim() || data.staff[id]?.puesto?.trim() || null;
  };
  const members: TeamCardMember[] = team
    .filter((person) => person.id !== project.manager?.id)
    .map((person) => ({
      staffId: person.id,
      name: person.name,
      role: roleOf(person.id),
      loadPct: (teamLoad[person.id]?.capacity ?? 0) > 0 ? person.loadPct : null,
    }));
  const manager = project.manager
    ? { staffId: project.manager.id, name: data.staff[project.manager.id]?.name ?? project.manager.name }
    : null;
  return <TeamCard manager={manager} members={members} level={level} className={className} />;
}

/**
 * "Fotos de obra": read after first paint (`qk.proyectos.fotos(id)`, not part
 * of the page prefetch), so the carousel never blocks the LCP; a skeleton of
 * the carousel's size holds its place.
 */
export function FotosDeObraCard({ projectId, canUpload, className }: { projectId: string; canUpload: boolean; className?: string }) {
  const fotos = useQuery(proyectoFotosOptions(projectId));
  const viewAllHref = `/proyectos/${encodeURIComponent(projectId)}/archivos`;
  return (
    <section aria-label="Fotos de obra" className={cn("min-w-0", className)}>
      {fotos.isPending ? (
        <Skeleton aria-busy="true" className="aspect-[16/10] w-full rounded-xl" />
      ) : fotos.isError ? (
        <ErrorState title="No se pudieron cargar las fotos" onRetry={() => void fotos.refetch()} />
      ) : (
        <PhotoCarousel photos={fotos.data.photos.slice(0, 5)} viewAllHref={viewAllHref} canUpload={canUpload} />
      )}
    </section>
  );
}

/** "Actividad reciente": the newest lines of the merged feed, and the link to the whole history in the Ficha. */
export function ActividadTimeline({
  lines,
  status,
  onRetry,
  historyHref,
  className,
}: {
  lines: ActivityLine[];
  status: "pending" | "error" | "success";
  onRetry(): void;
  historyHref: string;
  className?: string;
}) {
  return (
    <section
      aria-labelledby="resumen-actividad"
      className={cn("flex min-w-0 flex-col gap-3 rounded-[14px] border border-border bg-card p-[22px] text-card-foreground shadow-(--shadow-card)", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="resumen-actividad" className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
          <Activity aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          Actividad reciente
        </h2>
        <Link
          href={historyHref}
          className="text-[13px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Ver actividad completa →
        </Link>
      </div>
      {status === "pending" ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : status === "error" ? (
        <ErrorState title="No se pudo cargar esta sección" onRetry={onRetry} />
      ) : lines.length === 0 ? (
        <p className="py-2 text-sm text-muted-foreground">Aún no hay actividad</p>
      ) : (
        <ol className="flex flex-col">
          {lines.map((line) => (
            <li key={line.id} className="flex gap-3 border-b border-muted py-2.5 last:border-b-0">
              <span
                aria-hidden="true"
                className="inline-flex size-[30px] flex-none items-center justify-center rounded-full bg-secondary text-[11px] font-semibold text-secondary-foreground"
              >
                {initialsOf(line.actor)}
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[13px] text-foreground">
                  <strong className="font-semibold">{line.actor}</strong>{" "}
                  {line.href ? (
                    <Link href={line.href} className="underline-offset-4 hover:underline">
                      {line.text}
                    </Link>
                  ) : (
                    line.text
                  )}
                </span>
                {line.when ? <span className="font-mono text-[11.5px] text-muted-foreground">{line.when}</span> : null}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
