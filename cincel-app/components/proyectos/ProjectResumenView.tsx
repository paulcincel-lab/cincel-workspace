"use client";

import Link from "next/link";
import { useId, useMemo, useState, type ReactNode } from "react";
import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";

import { ProjectNoEtapa } from "@/components/proyectos/ProjectNoEtapa";
import { useQuickAddCreate } from "@/components/tareas/quick-add-create";
import { Button } from "@/components/ui/shadcn/button";
import { NextUpList } from "@/components/widgets/NextUpList";
import { ProjectProgressCard } from "@/components/widgets/ProjectProgressCard";
import {
  ActividadTimeline,
  ClienteCard,
  FotosDeObraCard,
  InformacionGeneralCard,
  ResumenTeamCard,
} from "@/components/widgets/ResumenV2Cards";
import { etapaTone } from "@/components/widgets/resumen-tones";
import { StatusDonutWidget } from "@/components/widgets/StatusDonutWidget";
import { resolveActivitiesCapabilities, resolveProjectsCapabilities } from "@/lib/auth/permissions";
import { setTaskStatusAction } from "@/lib/actions/tasks-actions";
import { etapaColorSlot } from "@/lib/etapas/compat";
import { nextLabel, resumenActivity, tareasChipHref } from "@/lib/proyectos/resumen-v2";
import {
  nextEtapaHint,
  RESUMEN_NO_ETAPA,
  shortDate,
  type EtapaProgress,
  type ProjectSummaryInput,
} from "@/lib/proyectos/project-summary";
import {
  resumenEtapaBars,
  resumenEtapaProgress,
  resumenHeroCounts,
  resumenNextCards,
  resumenStatusCounts,
  resumenTeamLoadCards,
  EMPTY_RESUMEN_SUMMARY,
} from "@/lib/proyectos/resumen-summary";
import { useActionMutation } from "@/lib/query/mutation";
import { qk } from "@/lib/query/keys";
import { proyectoHistoryOptions, proyectoResumenSummaryOptions } from "@/lib/query/options/proyectos";
import { useNewTaskUi } from "@/lib/stores/new-task-store";
import { useQuickAddRecent } from "@/lib/stores/quick-add-store";
import { selectAuthenticatedUser, useSessionStore } from "@/lib/stores/session-store";
import { staggerStyle } from "@/lib/ui/motion";
import { cn } from "@/lib/utils";

export type ProjectResumenViewProps = { data: ProjectSummaryInput };

const NEXT_TASKS = 4;
/** Section entrance stagger (frame: 60 ms). */
const SECTION_STEP_MS = 60;

const CARD = "rounded-[14px] border border-border bg-card text-card-foreground shadow-(--shadow-card)";
const LINK = "text-[13px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function etapaLine(step: EtapaProgress): string {
  if (step.state === "done") return `${step.pct}%${step.open > 0 ? ` · ${plural(step.open, "pendiente", "pendientes")}` : ""}`;
  if (step.state === "current") return `${step.pct}% · en curso`;
  return step.startsOn ? `Inicia ${shortDate(step.startsOn)}` : "Sin iniciar";
}

/** One bar per started etapa with its percentage, and "Siguiente: …" (the progress card footer). */
function EtapaTrack({
  progress,
  data,
  nextEtapa,
}: {
  progress: EtapaProgress[];
  data: ProjectSummaryInput;
  nextEtapa: { name: string } | null;
}) {
  const { etapaCatalog } = data;
  if (progress.length === 0) return null;
  return (
    <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {progress.map((step) => {
        const stepTone = etapaTone(step.key, etapaCatalog);
        return (
          <li key={step.etapaId} className="flex min-w-0 flex-col gap-1.5">
            <span
              aria-hidden="true"
              className={cn("block h-2 overflow-hidden rounded-full", step.state === "next" && "bg-muted")}
              style={
                step.state === "done"
                  ? { background: stepTone.color }
                  : step.state === "current"
                    ? { background: stepTone.soft }
                    : undefined
              }
            >
              {step.state === "current" ? (
                <span
                  className="grow-x block h-full rounded-full"
                  style={{ width: `${step.pct}%`, background: stepTone.color, ["--anim-delay" as string]: "300ms" }}
                />
              ) : null}
            </span>
            <span
              className="truncate text-[13px] font-semibold"
              style={{ color: step.state === "next" ? "var(--foreground)" : stepTone.ink }}
            >
              {step.label}
            </span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">{etapaLine(step)}</span>
          </li>
        );
      })}
      {nextEtapa ? (
        <li data-slot="etapa-next" className="flex min-w-0 flex-col justify-end gap-1.5">
          <span className="truncate text-[13px] text-muted-foreground">Siguiente: {nextEtapa.name}</span>
        </li>
      ) : null}
    </ol>
  );
}

function EtapaBars({ progress, data }: { progress: EtapaProgress[]; data: ProjectSummaryInput }) {
  const label = `Avance por etapa: ${progress.map((step) => `${step.label} ${step.pct}%`).join(", ")}`;
  return (
    <>
      <div role="img" aria-label={label} className="flex flex-col gap-3.5">
        {progress.map((step, index) => {
          const tone = etapaTone(step.key, data.etapaCatalog);
          return (
            <div key={step.etapaId} aria-hidden="true" className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span className="truncate text-foreground">{step.label}</span>
                <span className="font-mono tabular-nums text-foreground">{step.pct}%</span>
              </div>
              <span className="block h-3 overflow-hidden rounded-full" style={{ background: tone.soft }}>
                <span
                  className="grow-x block h-full rounded-full"
                  style={{ width: `${step.pct}%`, background: tone.color, ...staggerStyle(index, 80) }}
                />
              </span>
            </div>
          );
        })}
      </div>
      <table className="sr-only">
        <caption>Avance por etapa</caption>
        <thead>
          <tr>
            <th scope="col">Etapa</th>
            <th scope="col">Avance</th>
            <th scope="col">Tareas</th>
          </tr>
        </thead>
        <tbody>
          {progress.map((step) => (
            <tr key={step.etapaId}>
              <th scope="row">{step.label}</th>
              <td>{step.pct}%</td>
              <td>{step.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function SectionCard({
  title,
  index,
  className,
  children,
}: {
  title: string;
  index: number;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(CARD, "rise lift flex min-w-0 flex-col gap-4 p-[22px]", className)}
      style={staggerStyle(index, SECTION_STEP_MS)}
    >
      <h2 id={id} className="text-[15px] font-semibold text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The one Resumen of a project (Proyectos has a single experience): the
 * 3-column grid of the Cincel design system. Progress card (2 columns) and
 * the photos, Información general, Cliente and Equipo, the status donut, the
 * etapa bars and "Lo que sigue", then "Actividad reciente" across the bottom.
 * The counts, etapa bars and next tasks come from the server's task numbers
 * (`qk.proyectos.resumenSummary(id)`), which a quick-add refreshes. Budget
 * data is never rendered here. Every chart has `role="img"`, a label and a
 * visually hidden table with the same numbers.
 */
export function ProjectResumenView({ data }: ProjectResumenViewProps) {
  const project = data.project;
  const projectId = project.id;
  const { etapaCatalog } = data;
  const { data: summaryData } = useSuspenseQuery(proyectoResumenSummaryOptions(projectId));
  const summary = summaryData ?? EMPTY_RESUMEN_SUMMARY;
  const history = useInfiniteQuery(proyectoHistoryOptions(projectId));
  const user = useSessionStore(selectAuthenticatedUser);
  // No signed-in user (not yet seeded) means no create permission.
  const canCreate = useMemo(() => (user ? resolveActivitiesCapabilities(user).canCreateActivity : false), [user]);
  const canChangeStatus = useMemo(() => (user ? resolveActivitiesCapabilities(user).statusScope !== "none" : false), [user]);
  const canUploadPhotos = useMemo(() => (user ? resolveProjectsCapabilities(user).canEditProjectGeneral : false), [user]);
  // "Lo que sigue" check boxes (#1213): complete a task or put it back; the project's queries refresh.
  const setStatus = useActionMutation<{ id: string; done: boolean }, unknown>(
    ({ id, done }) => setTaskStatusAction(id, done ? "completado" : "pendiente"),
    { invalidate: () => [qk.proyectos.detail(projectId), qk.proyectos.list()] },
  );
  const { create } = useQuickAddCreate();
  const recentIds = useQuickAddRecent((state) => state.recent);
  const openNewTask = useNewTaskUi((state) => state.openNewTask);
  const [now] = useState(() => new Date());

  const historyStatus = history.isPending ? "pending" : history.isError && !history.data ? "error" : "success";
  const events = useMemo(() => history.data?.pages[0]?.events ?? [], [history.data]);

  const progress = useMemo(() => resumenEtapaProgress(summary, etapaCatalog, project), [summary, etapaCatalog, project]);
  const bars = useMemo(() => resumenEtapaBars(summary, etapaCatalog, project), [summary, etapaCatalog, project]);
  const counts = useMemo(() => resumenStatusCounts(summary), [summary]);
  const team = useMemo(() => resumenTeamLoadCards(data, summary), [data, summary]);
  const lines = useMemo(() => resumenActivity(data, events, now), [data, events, now]);
  const heroCounts = resumenHeroCounts(summary);
  // Just-created tasks first, then the urgency order.
  const next = resumenNextCards(summary, recentIds, NEXT_TASKS);

  const current = progress.find((step) => step.state === "current") ?? null;
  const real = Math.max(0, Math.min(100, Math.round(data.portfolio?.real ?? project.progress)));
  const nextEtapa = nextEtapaHint(etapaCatalog, project);
  const projectHref = `/proyectos/${encodeURIComponent(projectId)}`;

  return (
    <div className="grid grid-cols-1 gap-[18px] lg:grid-cols-3">
      <div className="flex min-w-0 lg:col-span-2">
        <ProjectProgressCard
          className="flex-1"
          progress={real}
          etapa={current ? { name: current.label, colorSlot: etapaColorSlot(current.key), fase: data.taskStats.currentPhase } : null}
          next={nextLabel(data.portfolio?.nextDelivery ?? null)}
          open={heroCounts.open}
          overdue={heroCounts.overdue}
          openHref={tareasChipHref(projectId, "abiertas")}
          overdueHref={tareasChipHref(projectId, "vencidas")}
          footer={
            progress.length === 0 ? (
              <ProjectNoEtapa projectId={projectId} etapas={etapaCatalog} />
            ) : (
              <EtapaTrack progress={progress} data={data} nextEtapa={nextEtapa} />
            )
          }
        />
      </div>
      <FotosDeObraCard projectId={projectId} canUpload={canUploadPhotos} />

      <InformacionGeneralCard data={data} />
      <ClienteCard data={data} />
      <ResumenTeamCard data={data} team={team} />

      <SectionCard title="Tareas por estatus" index={1}>
        <StatusDonutWidget
          counts={counts}
          empty={
            <div className="flex flex-col items-start gap-3">
              <p className="text-sm text-muted-foreground">Este proyecto aún no tiene tareas</p>
              {canCreate ? (
                <Button type="button" onClick={() => openNewTask({ projectId }, "proyecto")}>
                  Nueva tarea
                </Button>
              ) : null}
            </div>
          }
        />
      </SectionCard>
      <SectionCard title="Avance por etapa" index={2}>
        {bars.length > 0 ? (
          <EtapaBars progress={bars} data={data} />
        ) : (
          <p className="text-sm text-muted-foreground">{RESUMEN_NO_ETAPA}</p>
        )}
      </SectionCard>
      <NextUpList
        className={cn(CARD, "rise lift p-[22px]")}
        style={staggerStyle(3, SECTION_STEP_MS)}
        action={
          <Link href={`/tareas?proyecto=${encodeURIComponent(projectId)}`} className={LINK}>
            Ver tareas →
          </Link>
        }
        items={next.map((task) => ({
            id: task.id,
            title: task.title,
            dueOn: task.dueDate,
            done: false,
            progress: task.subtasks.total > 0 ? Math.round((task.subtasks.done / task.subtasks.total) * 100) : 0,
          }))}
        onToggle={canChangeStatus ? (id, done) => setStatus.mutate({ id, done }) : undefined}
        onAdd={
          canCreate
            ? (title) =>
                void create({
                  title,
                  projectId,
                  etapaId: null,
                  assigneeId: null,
                  dueDate: null,
                  priority: "media",
                })
            : undefined
        }
      />

      <ActividadTimeline
        lines={lines}
        status={historyStatus}
        onRetry={() => void history.refetch()}
        historyHref={`${projectHref}/ficha`}
        className="lg:col-span-3"
      />
    </div>
  );
}
