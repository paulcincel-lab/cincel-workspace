/**
 * zod inputs of the Talentos v2 actions (#1278): shared by the stubs and the
 * issues that implement them, so each action parses the same shape. Plain
 * module (a `"use server"` file can only export functions).
 */
import { z } from "zod";

import { REVIEW_SCORE_MAX, REVIEW_SCORE_MIN, SKILL_LABEL_MAX } from "@/lib/types/talentos-v2";

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const ContractTypeSchema = z.enum(["tiempo_completo", "medio_tiempo", "por_proyecto", "practicas"]);

export const PersonasOverviewFiltersSchema = z.object({
  q: z.string().max(200),
  area: z.string().max(120).nullable(),
  estado: z.enum(["todos", "activos", "vacaciones"]),
});

export const PersonaIdInputSchema = z.object({ id: uuid });

/** Editing the Información laboral fields that are new in v2. */
export const UpdatePersonaLaboralInputSchema = z.object({ staffId: uuid, contractType: ContractTypeSchema.nullable() });

export const SkillLabelSchema = z.string().trim().min(1).max(SKILL_LABEL_MAX);
export const AddPersonaSkillInputSchema = z.object({ staffId: uuid, label: SkillLabelSchema });
export const RemovePersonaSkillInputSchema = z.object({ staffId: uuid, skillId: uuid });
export const ReorderPersonaSkillsInputSchema = z.object({ staffId: uuid, skillIds: z.array(uuid).max(100) });

export const BenefitDraftSchema = z.object({
  name: z.string().trim().min(1).max(80),
  icon: optionalText(40),
  description: optionalText(300),
});
export const UpdateBenefitInputSchema = z.object({
  id: uuid,
  patch: BenefitDraftSchema.partial().extend({ active: z.boolean().optional(), sortOrder: z.number().int().optional() }),
});
export const SetPersonaBenefitsInputSchema = z.object({ staffId: uuid, benefitIds: z.array(uuid).max(100) });

export const PerformanceReviewDraftSchema = z.object({
  staffId: uuid,
  periodLabel: z.string().trim().min(1).max(80),
  reviewedOn: isoDate,
  score: z.number().min(REVIEW_SCORE_MIN).max(REVIEW_SCORE_MAX),
  feedback: optionalText(2000),
});
export const UpdatePerformanceReviewInputSchema = z.object({ id: uuid, patch: PerformanceReviewDraftSchema.omit({ staffId: true }).partial() });
export const PerformanceReviewIdInputSchema = z.object({ id: uuid });
