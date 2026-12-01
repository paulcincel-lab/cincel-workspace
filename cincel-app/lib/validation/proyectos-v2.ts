/**
 * zod inputs of the Proyectos v2 actions (#1197): shared by the stubs and the
 * phases that implement them, so each action parses the same shape. Plain
 * module (a `"use server"` file can only export functions).
 */
import { z } from "zod";

import { NEXT_STEP_NOTE_MAX, PROJECT_DESCRIPTION_MAX } from "@/lib/types/proyectos-v2";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const ProspectStageSchema = z.enum(["en_revision", "propuesta_enviada", "seguimiento"]);
export const ProjectKindSchema = z.enum(["residencial", "comercial", "oficinas", "otro"]);
export const ProjectScopeSchema = z.enum(["diseno", "construccion", "diseno_construccion", "decoracion"]);

/** `ProspectDraft`: the quick-add row and the inline edits; only the name is required. */
export const ProspectDraftSchema = z.object({
  name: z.string().trim().min(1).max(160),
  stage: ProspectStageSchema.optional(),
  estimatedValueMxn: z.number().nonnegative().nullable().optional(),
  nextStepOn: isoDate.nullable().optional(),
  nextStepNote: z.string().max(NEXT_STEP_NOTE_MAX).nullable().optional(),
  projectKind: ProjectKindSchema.nullable().optional(),
  scope: ProjectScopeSchema.nullable().optional(),
  clientId: uuid.nullable().optional(),
  managerId: uuid.nullable().optional(),
});

export const UpdateProspectInputSchema = z.object({ id: uuid, patch: ProspectDraftSchema.partial() });

export const ProspectIdInputSchema = z.object({ id: uuid });

/** Promotion to En proceso: the flow and the starting etapa are optional (default flow, auto-start rules). */
export const PromoteProspectInputSchema = z.object({
  id: uuid,
  flowId: uuid.optional(),
  /** Undefined follows the flow's auto-start; null starts no etapa; an id starts that etapa. */
  startWorkflowId: uuid.nullable().optional(),
  phaseIds: z.array(uuid).optional(),
});

export const SetProjectStatusInputSchema = z.object({
  id: uuid,
  change: z.enum(["pausar", "reanudar", "terminar", "reabrir"]),
});

export const SetProjectCoverInputSchema = z.object({
  id: uuid,
  /** The Drive file id of one of the project's photos; null removes the cover. */
  driveFileId: z.string().min(1).max(200).nullable(),
});

/** Text field of the Ficha: trimmed, blank means none. */
const infoText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

/**
 * `ProjectInfo` fields a person can edit in the Ficha (#1215): the patch of
 * `updateProjectInfoAction`. Only the keys present change; the end date cannot
 * precede the start date when both are in the patch.
 */
export const ProjectInfoPatchSchema = z
  .object({
    projectKind: ProjectKindSchema.nullable().optional(),
    projectType: infoText(120),
    addressStreet: infoText(200),
    addressCity: infoText(120),
    addressState: infoText(120),
    surfaceM2: z.number().positive().max(10_000_000).nullable().optional(),
    scope: ProjectScopeSchema.nullable().optional(),
    description: z.string().max(PROJECT_DESCRIPTION_MAX).nullable().optional(),
    startDate: isoDate.nullable().optional(),
    endDate: isoDate.nullable().optional(),
    managerId: uuid.nullable().optional(),
    coordinatorId: uuid.nullable().optional(),
  })
  .refine((p) => !p.startDate || !p.endDate || p.endDate >= p.startDate, {
    path: ["endDate"],
    message: "END_BEFORE_START",
  });

export type ProjectInfoPatch = z.infer<typeof ProjectInfoPatchSchema>;

export const UpdateProjectInfoInputSchema = z.object({
  id: uuid,
  patch: ProjectInfoPatchSchema,
});

/** `NewProjectDraft`: every field of the four steps. */
export const NewProjectDraftSchema = z.object({
  name: z.string().trim().min(1).max(120),
  clientId: uuid.nullable(),
  projectKind: ProjectKindSchema.nullable(),
  projectType: z.string().trim().max(120),
  surfaceM2: z.number().positive().nullable(),
  scope: ProjectScopeSchema.nullable(),
  description: z.string().max(PROJECT_DESCRIPTION_MAX),
  addressStreet: z.string().max(200),
  addressCity: z.string().max(120),
  addressState: z.string().max(120),
  startDate: isoDate.nullable(),
  endDate: isoDate.nullable(),
  coverDriveFileId: z.string().max(200).nullable(),
  flowId: uuid.nullable(),
  initialWorkflowId: uuid.nullable(),
  initialPhaseIds: z.array(uuid).max(50),
  managerId: uuid.nullable(),
  coordinatorId: uuid.nullable(),
  supportIds: z.array(uuid).max(50),
  newClientName: z.string().trim().min(1).max(160).nullable().optional(),
  originStaffId: uuid.nullable().optional(),
  prospectId: uuid.nullable().optional(),
});

/** `uploadObraPhotoAction` takes a `FormData` with the project id and the image. */
export const UploadObraPhotoFieldsSchema = z.object({ projectId: uuid });
