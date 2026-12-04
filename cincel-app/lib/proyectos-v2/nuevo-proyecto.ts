import { NewProjectDraftSchema } from "@/lib/validation/proyectos-v2";
import {
  PROJECT_DESCRIPTION_MAX,
  PROJECT_KIND_LABEL,
  type NewProjectDraft,
  type ProjectKind,
} from "@/lib/types/proyectos-v2";
import type { ProjectCreateStartOptions } from "@/lib/types/core";
import type { NuevoProyectoStep } from "@/lib/stores/nuevo-proyecto-store";

/**
 * Pure helpers of the Nuevo proyecto wizard (#1217, plan P8): the labels of
 * the steps, the per-step validation (the same rules the server's
 * `NewProjectDraftSchema` enforces, with Spanish copy) and the create input.
 */

export const NUEVO_PROYECTO_STEP_LABEL: Record<NuevoProyectoStep, string> = {
  info: "Información general",
  alcance: "Alcance y etapas",
  equipo: "Equipo",
  confirmar: "Confirmación",
};

export type NuevoProyectoErrors = Partial<
  Record<
    | "name"
    | "clientId"
    | "projectKind"
    | "projectType"
    | "location"
    | "surfaceM2"
    | "scope"
    | "originStaffId"
    | "description"
    | "endDate"
    | "phases"
    | "coordinatorId"
    | "supportIds",
    string
  >
>;

/** `originRequired`: "Quién trajo el proyecto" is admin data, so only an admin must fill it. */
type Extras = { originRequired: boolean };

/** The etapa (and its fases) a draft starts with; null for "Ninguno" or when the viewer can't pick one. */
export function draftStartEtapa(options: ProjectCreateStartOptions | null | undefined, draft: NewProjectDraft) {
  if (!options || !draft.initialWorkflowId) return null;
  return options.etapas.find((e) => e.id === draft.initialWorkflowId) ?? null;
}

/** The flow a draft is in: the picked one, else the default flow. */
export function draftFlow(options: ProjectCreateStartOptions | null | undefined, draft: NewProjectDraft) {
  const flows = options?.flows ?? [];
  return flows.find((f) => f.id === draft.flowId) ?? flows.find((f) => f.isDefault) ?? flows[0] ?? null;
}

/**
 * The start fields of a flow: its first etapa (the mock preselects it, #1165),
 * with every fase checked.
 */
export function startForFlow(
  options: ProjectCreateStartOptions,
  flowId: string | null,
): Pick<NewProjectDraft, "flowId" | "initialWorkflowId" | "initialPhaseIds"> {
  const flow = options.flows?.find((f) => f.id === flowId) ?? options.flows?.find((f) => f.isDefault) ?? options.flows?.[0];
  const inFlow = flow?.workflowIds;
  const etapa = inFlow
    ? inFlow.map((id) => options.etapas.find((e) => e.id === id)).find((e) => e !== undefined)
    : options.etapas.find((e) => e.id === (flow ? flow.defaultWorkflowId : options.defaultWorkflowId));
  return {
    flowId: flow?.id ?? null,
    initialWorkflowId: etapa?.id ?? null,
    initialPhaseIds: etapa ? etapa.phases.map((p) => p.id) : [],
  };
}

/** Picks an etapa (or null for "Ninguno") with all its fases checked. */
export function startForEtapa(
  options: ProjectCreateStartOptions,
  workflowId: string | null,
): Pick<NewProjectDraft, "initialWorkflowId" | "initialPhaseIds"> {
  const etapa = workflowId ? options.etapas.find((e) => e.id === workflowId) : undefined;
  return { initialWorkflowId: etapa?.id ?? null, initialPhaseIds: etapa ? etapa.phases.map((p) => p.id) : [] };
}

/** "120" or "120,5" or "120.5" to a number; null for empty; NaN for text. */
export function parseSurface(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!clean) return null;
  return /^\d+(\.\d+)?$/.test(clean) ? Number(clean) : Number.NaN;
}

/** Validates one step of the draft. An empty object means the step can continue. */
export function validateStep(
  step: NuevoProyectoStep,
  draft: NewProjectDraft,
  extras: Extras,
  options?: ProjectCreateStartOptions | null,
): NuevoProyectoErrors {
  const errors: NuevoProyectoErrors = {};
  if (step === "info") {
    if (!draft.name.trim()) errors.name = "El nombre del proyecto es obligatorio.";
    if (!draft.clientId && !draft.newClientName?.trim()) errors.clientId = "Elige el cliente.";
    if (!draft.projectKind) errors.projectKind = "Elige el tipo de proyecto.";
    else if (draft.projectKind === "otro" && !draft.projectType.trim()) errors.projectType = "Describe el tipo de proyecto.";
    if (!draft.addressCity.trim() && !draft.addressStreet.trim()) errors.location = "Escribe la ubicación del proyecto.";
    if (draft.surfaceM2 !== null && !(draft.surfaceM2 > 0)) errors.surfaceM2 = "La superficie debe ser un número mayor que 0.";
    if (!draft.scope) errors.scope = "Elige el alcance.";
    if (extras.originRequired && !draft.originStaffId) errors.originStaffId = "Elige quién trajo el proyecto.";
    if (draft.description.length > PROJECT_DESCRIPTION_MAX) {
      errors.description = `La descripción admite hasta ${PROJECT_DESCRIPTION_MAX} caracteres.`;
    }
    if (draft.startDate && draft.endDate && draft.endDate < draft.startDate) {
      errors.endDate = "La fecha de entrega no puede ser anterior al inicio.";
    }
  } else if (step === "alcance") {
    const etapa = draftStartEtapa(options, draft);
    if (etapa && etapa.phases.length > 0 && draft.initialPhaseIds.length === 0) errors.phases = "Elige al menos una fase.";
  } else if (step === "equipo") {
    if (draft.coordinatorId && draft.coordinatorId === draft.managerId) {
      errors.coordinatorId = "El coordinador debe ser distinto del responsable.";
    }
  }
  return errors;
}

/** Validates every step before "Crear proyecto": the first step with errors, or null. */
export function firstInvalidStep(
  draft: NewProjectDraft,
  extras: Extras,
  options?: ProjectCreateStartOptions | null,
): { step: NuevoProyectoStep; errors: NuevoProyectoErrors } | null {
  for (const step of ["info", "alcance", "equipo"] as const) {
    const errors = validateStep(step, draft, extras, options);
    if (Object.keys(errors).length > 0) return { step, errors };
  }
  return null;
}

/** The input of `createProjectV2Action`: the draft trimmed, the type text filled from the kind, the support list without the manager. */
export function buildCreateInput(draft: NewProjectDraft): NewProjectDraft {
  const kind: ProjectKind | null = draft.projectKind;
  const projectType = kind === "otro" ? draft.projectType.trim() : kind ? PROJECT_KIND_LABEL[kind] : "";
  const supportIds = draft.supportIds.filter((id) => id !== draft.managerId && id !== draft.coordinatorId);
  return {
    ...draft,
    name: draft.name.trim(),
    projectType,
    addressStreet: draft.addressStreet.trim(),
    addressCity: draft.addressCity.trim(),
    addressState: draft.addressState.trim(),
    newClientName: draft.clientId ? null : (draft.newClientName?.trim() || null),
    supportIds,
  };
}

/** True when the built input passes the server's zod schema. */
export function isCreateInputValid(input: NewProjectDraft): boolean {
  return NewProjectDraftSchema.safeParse(input).success;
}
