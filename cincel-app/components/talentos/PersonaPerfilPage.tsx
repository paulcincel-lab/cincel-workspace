"use client";

import Link from "next/link";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Cake, Ellipsis, Mail, MapPin, MessageCircle, Pencil, Phone, ShieldAlert, ListChecks } from "lucide-react";

import { AnalisisChavitaCard } from "@/components/talentos/AnalisisChavitaCard";
import { BienestarCard } from "@/components/talentos/BienestarCard";
import { EvaluacionesCard } from "@/components/talentos/EvaluacionesCard";
import { ExperienciaProyectosCard } from "@/components/talentos/ExperienciaProyectosCard";
import { HabilidadesCard } from "@/components/talentos/HabilidadesCard";
import { InformacionLaboralCard } from "@/components/talentos/InformacionLaboralCard";
import { PersonaFotoButton } from "@/components/talentos/PersonaFotoButton";
import { PersonaLaboralSheet } from "@/components/talentos/PersonaLaboralSheet";
import { VacacionesCard } from "@/components/talentos/VacacionesCard";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/shadcn/avatar";
import { Button, buttonVariants } from "@/components/ui/shadcn/button";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/shadcn/breadcrumb";
import { Card } from "@/components/ui/shadcn/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { ActivityFeedWidget } from "@/components/widgets/ActivityFeedWidget";
import { AttentionListWidget } from "@/components/widgets/AttentionListWidget";
import { mailtoHref, telHref } from "@/lib/clientes-v2/ficha-format";
import { cuttoLinks } from "@/lib/integrations/cutto-links";
import { emergencyContactLine, formatBirthday, profileInitials } from "@/lib/personas-v2/perfil-format";
import { personasDetailOptions } from "@/lib/query/options/personas";
import {
  personaAnalisisOptions,
  personaBienestarOptions,
  personaExperienciaOptions,
  personaPerfilOptions,
  personaReviewsOptions,
  personaSkillsOptions,
} from "@/lib/query/options/talentos-v2";
import { usePersonasUi } from "@/lib/stores/personas-ui";
import { cn } from "@/lib/utils";

/**
 * The worker profile `/personas/equipo/[id]` (#1282, slide 12): breadcrumb and
 * the header card (large photo with "Cambiar foto", name, puesto | área, mail,
 * phone, birthday, address and emergency contact per D13, Editar and `⋯`),
 * Vacaciones beside it, then the cards in three columns: Información laboral
 * and Bienestar; Habilidades, Análisis de Chavita and Evaluaciones; Experiencia
 * en proyectos. Tareas asignadas and Actividad reciente stay as a second row.
 * One experience, no Estilos. Reads `qk.personas.perfil(id)` and the cards'
 * keys, which the page prefetches; each card is owned by its own issue.
 */
export type PersonaPerfilPageProps = {
  staffId: string;
  /** The profile is the viewer's own: shows "Mis vacaciones". */
  isSelf?: boolean;
  /** The viewer decides vacation requests: shows the approval queue. */
  canDecideVacations?: boolean;
  className?: string;
};

export const RECENT_ACTIVITY_TITLE = "Actividad reciente";
export const RECENT_ACTIVITY_EMPTY = "Sin actividad reciente";

function NotFound() {
  return (
    <div data-slot="persona-not-found" className="flex flex-col items-start gap-3">
      <h1 className="text-2xl font-semibold">Persona no encontrada</h1>
      <p className="text-sm text-muted-foreground">No existe una persona con este identificador o no tienes acceso a ella.</p>
      <Link href="/personas" className={buttonVariants()}>
        Volver a personas
      </Link>
    </div>
  );
}

function ContactRow({ icon: Icon, children }: { icon: typeof Mail; children: React.ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-2 text-sm">
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </li>
  );
}

export function PersonaPerfilPage({ staffId, isSelf = false, canDecideVacations = false, className }: PersonaPerfilPageProps) {
  const { data: perfil } = useSuspenseQuery(personaPerfilOptions(staffId));
  const { data: skills } = useSuspenseQuery(personaSkillsOptions(staffId));
  const { data: experiencia } = useSuspenseQuery(personaExperienciaOptions(staffId));
  const { data: analisis } = useSuspenseQuery(personaAnalisisOptions(staffId));
  const { data: bienestar } = useSuspenseQuery(personaBienestarOptions(staffId));
  const { data: reviews } = useSuspenseQuery(personaReviewsOptions(staffId));
  const { data: detail } = useSuspenseQuery(personasDetailOptions(staffId));
  const setEditOpen = usePersonasUi((s) => s.setPerfilEditOpen);
  if (!perfil) return <NotFound />;

  const mail = mailtoHref(perfil.email);
  const tel = telHref(perfil.phone);
  const birthday = formatBirthday(perfil.birthday);
  const emergency = emergencyContactLine(perfil.private?.emergencyContact ?? null);
  const address = perfil.private?.address ?? null;
  const subtitle = [perfil.puesto, perfil.area ? `Área ${perfil.area}` : null].filter(Boolean).join(" | ");
  const chat = cuttoLinks.personChatUrl(perfil.email);
  const openCount = detail?.tasks.length ?? 0;

  return (
    <div data-slot="persona-perfil" className={cn("flex flex-col gap-6", className)}>
      <Breadcrumb aria-label="Ruta">
        <BreadcrumbList className="text-sm">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/personas" />}>Personas</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{perfil.name}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card data-slot="persona-header" className="lg:col-span-2">
          <div className="flex flex-wrap items-start gap-4 px-6 sm:gap-6">
            <div className="relative shrink-0">
              <Avatar className="size-28 rounded-lg after:rounded-lg sm:size-36">
                {perfil.photoUrl ? <AvatarImage src={perfil.photoUrl} alt={`Foto de ${perfil.name}`} className="rounded-lg" /> : null}
                <AvatarFallback className="rounded-lg text-3xl font-semibold">{profileInitials(perfil.name)}</AvatarFallback>
              </Avatar>
              {perfil.can.changePhoto ? (
                <PersonaFotoButton
                  staffId={perfil.id}
                  hasPhoto={perfil.photoUrl !== null}
                  isSelf={isSelf}
                  className="absolute right-2 bottom-2"
                />
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <h1 className="min-w-0 text-3xl font-bold tracking-tight [overflow-wrap:anywhere]">{perfil.name}</h1>
                {subtitle ? <p className="text-base text-muted-foreground">{subtitle}</p> : null}
              </div>
              <ul className="flex flex-col gap-1.5">
                {mail && perfil.email ? (
                  <ContactRow icon={Mail}>
                    <a href={mail} className="underline-offset-4 hover:underline">
                      {perfil.email}
                    </a>
                  </ContactRow>
                ) : null}
                {tel && perfil.phone ? (
                  <ContactRow icon={Phone}>
                    <a href={tel} className="underline-offset-4 hover:underline">
                      {perfil.phone}
                    </a>
                  </ContactRow>
                ) : null}
                {birthday ? (
                  <ContactRow icon={Cake}>
                    <span className="font-semibold">Cumpleaños:</span> {birthday}
                  </ContactRow>
                ) : null}
                {address ? (
                  <ContactRow icon={MapPin}>
                    <span className="font-semibold">Dirección:</span> {address}
                  </ContactRow>
                ) : null}
                {emergency ? (
                  <ContactRow icon={ShieldAlert}>
                    <span className="font-semibold">Contacto de emergencia:</span> {emergency.who}
                    {emergency.phone ? (
                      <>
                        {emergency.who ? " · " : ""}
                        <a href={telHref(emergency.phone) ?? undefined} className="underline-offset-4 hover:underline">
                          {emergency.phone}
                        </a>
                      </>
                    ) : null}
                  </ContactRow>
                ) : null}
              </ul>
            </div>
            <div className="flex items-center gap-2">
              {perfil.can.edit ? (
                <Button type="button" variant="outline" onClick={() => setEditOpen(true)}>
                  <Pencil aria-hidden="true" />
                  Editar
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button type="button" variant="outline" size="icon" aria-label="Más acciones" />}>
                  <Ellipsis aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-max min-w-44">
                  {chat ? (
                    <DropdownMenuItem
                      render={
                        <a
                          href={chat}
                          target="_blank"
                          rel="noopener"
                          aria-label={`Abrir chat en Cutto con ${perfil.name} (se abre en una pestaña nueva)`}
                        />
                      }
                    >
                      <MessageCircle aria-hidden="true" />
                      Abrir chat en Cutto
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem render={<Link href={`/tareas?responsable=${encodeURIComponent(perfil.id)}`} />}>
                    <ListChecks aria-hidden="true" />
                    Ver tareas asignadas
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </Card>
        <VacacionesCard vacaciones={perfil.vacaciones} showMine={isSelf} showQueue={canDecideVacations} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-4">
          <InformacionLaboralCard perfil={perfil} />
          <BienestarCard staffId={perfil.id} data={bienestar} canEdit={perfil.can.manageBenefits} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <HabilidadesCard staffId={perfil.id} data={skills} canEdit={perfil.can.manageSkills} />
          {analisis ? <AnalisisChavitaCard analisis={analisis} /> : null}
          <EvaluacionesCard staffId={perfil.id} data={reviews} />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <ExperienciaProyectosCard data={experiencia} />
        </div>
      </div>

      {detail ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <AttentionListWidget
            title="Tareas asignadas"
            items={detail.tasks}
            totalCount={detail.stats.find((s) => s.key === "abiertas")?.value ?? openCount}
            moreHref={`/tareas?responsable=${encodeURIComponent(perfil.id)}`}
          />
          <ActivityFeedWidget title={RECENT_ACTIVITY_TITLE} emptyTitle={RECENT_ACTIVITY_EMPTY} items={detail.recentActivity} />
        </div>
      ) : null}

      <PersonaLaboralSheet staffId={perfil.id} name={perfil.name} contractType={perfil.laboral.contractType} />
    </div>
  );
}
