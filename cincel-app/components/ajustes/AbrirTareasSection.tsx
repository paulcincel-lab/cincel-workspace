"use client";

import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";

import { ChoiceCards, type ChoiceCardOption } from "@/components/ajustes/ChoiceCards";
import { SettingsSection } from "@/components/patterns/SettingsSection";
import { Badge } from "@/components/ui/shadcn/badge";
import { Button } from "@/components/ui/shadcn/button";
import { setMyTaskOpenModeAction, setOrgTaskOpenModeDefaultAction } from "@/lib/actions/task-open-mode-actions";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { taskOpenModeOptions } from "@/lib/query/options/me";
import { TASK_OPEN_MODE_LABELS, TASK_OPEN_MODES, type TaskOpenModeState } from "@/lib/tareas/task-open-mode";
import type { TaskOpenMode } from "@/lib/types/redesign";

export const ABRIR_TAREAS_DESCRIPTIONS: Record<TaskOpenMode, string> = {
  panel: "Como hasta ahora: la tarea se abre en un panel a la derecha y la vista sigue a la izquierda.",
  ventana: "La tarea completa se abre al centro, con el detalle a la izquierda y los comentarios a la derecha.",
};

/** Writes a saved state into `qk.me.taskOpenMode()`, which `TaskSheetRoute` reads. */
function writeState(qc: QueryClient, data: TaskOpenModeState): void {
  qc.setQueryData(qk.me.taskOpenMode(), data);
}

/** Decorative previews: a panel on the right, or a card centered over the view. */
function OpenModePreview({ mode }: { mode: TaskOpenMode }) {
  return (
    <span className="relative block h-20 overflow-hidden rounded-lg border border-border bg-background">
      <span className="absolute inset-x-2 top-2 h-1.5 rounded bg-muted" />
      <span className="absolute inset-x-2 top-5 h-1.5 rounded bg-muted" />
      {mode === "panel" ? (
        <span className="absolute inset-y-0 right-0 flex w-2/5 flex-col gap-1 border-l border-border bg-card p-1.5">
          <span className="h-1.5 rounded bg-muted" />
          <span className="flex-1 rounded bg-muted/60" />
        </span>
      ) : (
        <>
          <span className="absolute inset-0 bg-foreground/10" />
          <span className="absolute inset-x-[18%] inset-y-2 flex gap-1 rounded-md border border-border bg-card p-1.5">
            <span className="flex-1 rounded bg-muted" />
            <span className="flex-1 rounded bg-muted/60" />
          </span>
        </>
      )}
    </span>
  );
}

/**
 * "Abrir tareas" (#1301, canvas "Ajustes › Apariencia · Abrir tareas"): Panel
 * lateral or Ventana emergente for the viewer, with "Predeterminado" on the org
 * default. Whoever can manage the appearance also gets "Hacer predeterminado".
 * Picking the org default stores null, so the choice follows later changes of
 * the default.
 */
export function AparienciaAbrirTareasSection() {
  const query = useQuery(taskOpenModeOptions());
  const noteId = useId();
  const [error, setError] = useState<string | null>(null);
  const own = useActionMutation(setMyTaskOpenModeAction, { setData: writeState, onFormError: setError });
  const orgDefault = useActionMutation(setOrgTaskOpenModeDefaultAction, { setData: writeState, onFormError: setError });

  const state = query.data;
  const options: ChoiceCardOption<TaskOpenMode>[] = TASK_OPEN_MODES.map((mode) => ({
    value: mode,
    title: TASK_OPEN_MODE_LABELS[mode],
    description: state?.orgDefault === mode ? `${ABRIR_TAREAS_DESCRIPTIONS[mode]} Predeterminado del despacho.` : ABRIR_TAREAS_DESCRIPTIONS[mode],
    preview: <OpenModePreview mode={mode} />,
    footer: state?.orgDefault === mode ? <Badge variant="outline">Predeterminado</Badge> : undefined,
  }));

  return (
    <SettingsSection
      title="Abrir tareas"
      description="Cómo se abre una tarea al hacer clic en ella o en sus comentarios, en cualquier estilo."
    >
      {state ? (
        <>
          <ChoiceCards
            label="Abrir tareas"
            value={state.mode}
            options={options}
            disabled={own.isPending}
            describedBy={noteId}
            onChange={(next) => {
              setError(null);
              own.mutate(next === state.orgDefault ? null : next);
            }}
          />
          <p id={noteId} className="rounded-[10px] bg-muted px-3 py-2.5 text-[12.5px] text-muted-foreground">
            Tu elección cuenta sobre el predeterminado del despacho ({TASK_OPEN_MODE_LABELS[state.orgDefault]}).
          </p>
          {state.canMakeDefault ? (
            <div className="flex flex-wrap items-center gap-2">
              {TASK_OPEN_MODES.filter((mode) => mode !== state.orgDefault).map((mode) => (
                <Button
                  key={mode}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={orgDefault.isPending}
                  onClick={() => {
                    setError(null);
                    orgDefault.mutate(mode);
                  }}
                >
                  Hacer predeterminado: {TASK_OPEN_MODE_LABELS[mode]}
                </Button>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {query.isError ? "No se pudo cargar esta opción." : "Cargando…"}
        </p>
      )}
      <p role="status" aria-live="polite" className="text-sm text-destructive empty:hidden">
        {error ?? ""}
      </p>
    </SettingsSection>
  );
}
