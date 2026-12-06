/**
 * zod inputs of the Clientes v2 actions (#1267): shared by the stubs and the
 * issues that implement them, so each action parses the same shape. Plain
 * module (a `"use server"` file can only export functions).
 */
import { z } from "zod";

import { CLIENTE_CONTACTOS_MAX, CLIENT_NOTE_MAX } from "@/lib/types/clientes-v2";
import { ProjectKindSchema, ProspectStageSchema } from "@/lib/validation/proyectos-v2";

const uuid = z.string().uuid();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null));

export const ClienteKindSchema = z.enum(["empresa", "particular"]);
export const ClienteEstadoSchema = z.enum(["activo", "en_curso", "en_pausa", "terminado"]);

export const ClientesFiltersSchema = z.object({
  q: z.string().max(200),
  estado: ClienteEstadoSchema.nullable(),
  tipo: ClienteKindSchema.nullable(),
  giro: z.string().max(120).nullable(),
  orderBy: z.enum(["name", "projects", "since"]),
  orderDir: z.enum(["asc", "desc"]),
  cursor: z.string().max(300).nullable().optional(),
});

export const PotencialesFiltersSchema = z.object({
  q: z.string().max(200),
  tipoProyecto: ProjectKindSchema.nullable(),
  estado: ProspectStageSchema.nullable(),
});

export const ArchivadosFiltersSchema = z.object({
  q: z.string().max(200),
  giro: z.string().max(120).nullable(),
});

export const ClienteIdInputSchema = z.object({ id: uuid });

const optionalEmail = optionalText(200).refine((v) => v === null || z.email().safeParse(v).success, "INVALID");

/** One contact person of the form; the name is required. */
export const ClienteContactoDraftSchema = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1).max(160),
  role: optionalText(120),
  email: optionalEmail,
  phone: optionalText(40),
  isPrimary: z.boolean().default(false),
});

/** Nuevo cliente / Editar cliente (D5). */
export const ClienteDraftSchema = z.object({
  name: z.string().trim().min(1).max(160),
  kind: ClienteKindSchema,
  legalName: optionalText(200),
  industry: optionalText(120),
  email: optionalEmail,
  phone: optionalText(40),
  website: optionalText(300),
  location: optionalText(300),
  acquisitionChannel: optionalText(120),
  contacts: z.array(ClienteContactoDraftSchema).max(CLIENTE_CONTACTOS_MAX).optional(),
});

export const UpdateClienteInputSchema = z.object({ id: uuid, patch: ClienteDraftSchema.partial() });

/** Registro rápido: a prospect project plus its contact. */
export const PotencialDraftSchema = z.object({
  name: z.string().trim().min(1).max(160),
  projectKind: ProjectKindSchema,
  contactName: optionalText(160),
  phone: optionalText(40),
  email: optionalText(200),
  estado: ProspectStageSchema,
});

/** Editar un potencial: any subset of the Registro rápido fields. */
export const UpdatePotencialInputSchema = z.object({ id: uuid, patch: PotencialDraftSchema.partial() });

/** Convertir en cliente: promote the prospect and create or link the client. */
export const ConvertPotencialInputSchema = z.object({ id: uuid, clientId: uuid.nullable().optional() });

export const ClienteNotaBodySchema = z.string().trim().min(1).max(CLIENT_NOTE_MAX);

export const AddClienteNotaInputSchema = z.object({ contactId: uuid, body: ClienteNotaBodySchema });
export const UpdateClienteNotaInputSchema = z.object({ id: uuid, body: ClienteNotaBodySchema });
export const ClienteNotaIdInputSchema = z.object({ id: uuid });
