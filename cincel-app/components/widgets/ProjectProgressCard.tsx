import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";

import { ProgressRing } from "@/components/widgets/ProgressRing";
import { etapaTone, slotTone, type EtapaTone } from "@/components/widgets/resumen-tones";
import { shortDate, type EtapaProgress } from "@/lib/proyectos/project-summary";
import type { WorkflowRef } from "@/lib/types/core";
import { cn } from "@/lib/utils";

/**
 * The progress hero of the Resumen: the progress ring (current etapa's color
 * on its tint), "Etapa actual" with its fase, the etapa bar, "Siguiente" and
 * the abiertas, vencidas (and bloqueadas) chips.
 *
 * `steps` is the etapa track (done, current, next); without steps and with
 * `noEtapa`, that node takes the place of the etapa block (the empty state of
 * a project with no started etapa).
 */
export type ProjectProgressCardProps = {
  /** 0 to 100. */
  progress: number;
  /** The plan percentage shown under the ring; null hides it. */
  plan?: number | null;
  etapa: { name: string; colorSlot: number | null; fase: string | null } | null;
  next: { label: string; date: string | null } | null;
  open: number;
  overdue: number;
  blocked?: number;
  /** The etapa track under "Etapa actual". */
  steps?: EtapaProgress[];
  etapaCatalog?: WorkflowRef[];
  /** "Siguiente: {name}" after the last step. */
  nextEtapaName?: string | null;
  /** Replaces the etapa block when there are no steps. */
  noEtapa?: ReactNode;
  /** Overrides the tone derived from `etapa.colorSlot`. */
  tone?: EtapaTone;
  /** Where the "tareas abiertas" chip goes (the project's Tareas tab with that filter); a plain chip without it. */
  openHref?: string;
  /** Where the "vencidas" chip goes. */
  overdueHref?: string;
  /** Extra content under the card body. */
  footer?: ReactNode;
  className?: string;
  style?: CSSProperties;
};

const CARD = "rounded-[14px] border border-border bg-card text-card-foreground shadow-(--shadow-card)";
const CHIP = "inline-flex items-center rounded-full px-3 py-[5px] text-[13px] font-medium";

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function lowerFirst(text: string): string {
  return text ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function etapaLine(step: EtapaProgress): string {
  if (step.state === "done") return `${step.pct} %${step.open > 0 ? ` · ${plural(step.open, "pendiente", "pendientes")}` : ""}`;
  if (step.state === "current") return `${step.pct} % · en curso`;
  return step.startsOn ? `Inicia ${shortDate(step.startsOn)}` : "Sin iniciar";
}

export function ProjectProgressCard({
  progress,
  plan = null,
  etapa,
  next,
  open,
  overdue,
  openHref,
  overdueHref,
  blocked = 0,
  steps = [],
  etapaCatalog = [],
  nextEtapaName = null,
  noEtapa,
  tone: toneProp,
  footer,
  className,
  style,
}: ProjectProgressCardProps) {
  const real = Math.max(0, Math.min(100, Math.round(progress)));
  const planPct = plan === null ? null : Math.round(plan);
  const tone = toneProp ?? slotTone(etapa?.colorSlot);
  const showNoEtapa = steps.length === 0 && noEtapa !== undefined;

  return (
    <section
      aria-label="Avance del proyecto"
      data-slot="project-progress-card"
      className={cn(CARD, "flex flex-col gap-5 px-8 py-7", className)}
      style={{ backgroundImage: `radial-gradient(circle at 100% 0, ${tone.soft}, transparent 40%)`, ...style }}
    >
      <div className="flex flex-wrap items-center justify-center gap-8 sm:justify-start">
        <ProgressRing
          percent={real}
          size={160}
          stroke={14}
          color={tone.color}
          track={tone.soft}
          animated
          label={planPct === null ? `Avance ${real} %` : `Avance ${real} %, plan ${planPct} %`}
        >
          <span aria-hidden="true" className="relative flex flex-col items-center justify-center gap-1">
            <span className="font-mono text-[34px] leading-none font-semibold text-foreground tabular-nums">{real} %</span>
            {planPct !== null ? <span className="font-mono text-[11px] text-muted-foreground">PLAN {planPct} %</span> : null}
          </span>
        </ProgressRing>

        <div className="flex min-w-0 flex-[1_1_520px] flex-col gap-[18px]">
          {showNoEtapa ? (
            noEtapa
          ) : (
            <div className="flex flex-col gap-1">
              <span className="text-[13px] text-muted-foreground">Etapa actual</span>
              <span className="text-[22px] font-semibold" style={{ color: tone.ink }}>
                {etapa ? [etapa.name, etapa.fase].filter(Boolean).join(" · ") : "Sin etapa asignada"}
              </span>
            </div>
          )}

          {steps.length > 0 ? (
            <ol className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {steps.map((step) => {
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
                    <span className="font-mono text-xs text-muted-foreground tabular-nums">{etapaLine(step)}</span>
                  </li>
                );
              })}
              {nextEtapaName ? (
                <li data-slot="etapa-next" className="flex min-w-0 flex-col justify-end gap-1.5">
                  <span className="truncate text-[13px] text-muted-foreground">Siguiente: {nextEtapaName}</span>
                </li>
              ) : null}
            </ol>
          ) : null}

          <ul className="flex flex-wrap gap-2" aria-label="Indicadores">
            {open > 0 ? (
              <li className={cn(CHIP, "bg-muted text-foreground")}>
                {openHref ? <Link href={openHref}>{plural(open, "tarea abierta", "tareas abiertas")}</Link> : plural(open, "tarea abierta", "tareas abiertas")}
              </li>
            ) : null}
            {overdue > 0 ? (
              <li className={cn(CHIP, "bg-tint-destructive text-destructive-ink")}>
                {overdueHref ? <Link href={overdueHref}>{plural(overdue, "vencida", "vencidas")}</Link> : plural(overdue, "vencida", "vencidas")}
              </li>
            ) : null}
            {blocked > 0 ? (
              <li className={cn(CHIP, "bg-tint-warning text-warning-ink")}>{plural(blocked, "bloqueada", "bloqueadas")}</li>
            ) : null}
            {next ? (
              <li className={cn(CHIP, "bg-secondary text-secondary-foreground")}>
                Próxima: {lowerFirst(next.label)}
                {next.date ? (
                  <>
                    {" · "}
                    <span className="ml-1 font-mono tabular-nums">{shortDate(next.date)}</span>
                  </>
                ) : null}
              </li>
            ) : null}
          </ul>
        </div>
      </div>
      {footer}
    </section>
  );
}
