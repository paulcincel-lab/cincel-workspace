"use server";

import { z } from "zod";

import { requireCapabilityUser } from "@/lib/auth/session";
import { loadConsumoPersona, loadConsumoReport } from "@/lib/loaders/consumo";
import { ConsumoFiltersSchema, type ConsumoPersonDetail, type ConsumoReport } from "@/lib/metering/usage-report";
import { UuidSchema, parseInput } from "@/lib/validation/project-flow";

/**
 * Ajustes › Consumo page data (#1189), one action per `qk.consumo.report` /
 * `qk.consumo.persona`. Each parses its input and re-checks `canViewUsage`
 * inside its loader (FORBIDDEN otherwise). Read-only: no writes, no
 * revalidation.
 */

const PersonaInput = z.object({ staffId: UuidSchema, filters: ConsumoFiltersSchema });

export async function getConsumoReport(input: z.input<typeof ConsumoFiltersSchema>): Promise<ConsumoReport> {
  const filters = parseInput(ConsumoFiltersSchema, input);
  return loadConsumoReport(await requireCapabilityUser(), filters);
}

export async function getConsumoPersona(input: z.input<typeof PersonaInput>): Promise<ConsumoPersonDetail> {
  const parsed = parseInput(PersonaInput, input);
  return loadConsumoPersona(await requireCapabilityUser(), parsed);
}
