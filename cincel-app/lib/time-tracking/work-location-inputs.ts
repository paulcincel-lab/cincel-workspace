/**
 * Zod inputs of the work-location actions (#1193). Plain module, client-safe.
 * Coordinates never appear here: the browser check sends only its result.
 */
import { z } from "zod";

import { UuidSchema } from "@/lib/validation/redesign";

export const WorkLocationChoiceSchema = z.object({
  kind: z.enum(["oficina", "home_office", "obra", "otro"]),
  siteId: UuidSchema.nullish(),
  projectId: UuidSchema.nullish(),
  otherLabel: z.string().trim().max(120).nullish(),
  verification: z.enum(["sin_verificar", "dentro", "fuera"]).optional(),
});

export const ClockInInputSchema = z.object({
  source: z.enum(["sidebar", "login", "assistant"]),
  location: WorkLocationChoiceSchema.nullish(),
});

export const ChangeLocationInputSchema = z.object({ location: WorkLocationChoiceSchema });

export const MySegmentsInputSchema = z.object({ date: z.iso.date() });

export const CorrectSegmentInputSchema = z.object({
  segmentId: UuidSchema,
  location: WorkLocationChoiceSchema,
});

/** Ajustes › Ubicaciones (#1193). */
export const SaveWorkLocationSettingsSchema = z.object({
  ask: z.enum(["siempre", "solo_si_cambia", "nunca"]),
  allowChange: z.boolean(),
  verify: z.object({ enabled: z.boolean(), requireForOficinaObra: z.boolean() }),
  visibility: z.enum(["admin_direccion", "lideres", "equipo_en_oficina"]),
  useProjectAddressAsSite: z.boolean(),
});

export const SaveWorkSiteSchema = z.object({
  id: UuidSchema.optional(),
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().max(300).nullable().transform((v) => (v ? v : null)),
  radiusM: z.number().int().min(10).max(5000),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  active: z.boolean(),
});

const WorkDefaultsFields = {
  defaultKind: z.enum(["oficina", "home_office", "obra", "otro"]).nullable(),
  defaultSiteId: UuidSchema.nullable(),
  homeOfficeDaysPerWeek: z.number().int().min(0).max(7).nullable(),
};

export const SaveStaffWorkDefaultsSchema = z.object({ staffId: UuidSchema, ...WorkDefaultsFields });

export const ApplyPositionWorkDefaultsSchema = z.object({ positionId: UuidSchema, ...WorkDefaultsFields });
