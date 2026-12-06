"use server";

import type { z } from "zod";

import { requireCapabilityUser } from "@/lib/auth/session";
import {
  loadArchivados,
  loadClienteArchivePreview,
  loadClienteFicha,
  loadClienteNotas,
  loadClientes,
  loadPotenciales,
} from "@/lib/loaders/clientes-v2";
import type {
  ArchivadosPageData,
  ClienteArchivePreview,
  ClienteFicha,
  ClienteNotasData,
  ClientesPageData,
  PotencialesPageData,
} from "@/lib/types/clientes-v2";
import {
  ArchivadosFiltersSchema,
  ClienteIdInputSchema,
  ClientesFiltersSchema,
  PotencialesFiltersSchema,
} from "@/lib/validation/clientes-v2";
import { parseInput } from "@/lib/validation/project-flow";

/**
 * Clientes v2 page-data reads (#1267). Each one parses its input, requires a
 * staff session (a guest gets FORBIDDEN) and hands the viewer to its loader in
 * `lib/loaders/clientes-v2.ts`, which re-checks the capability. Read-only: no
 * revalidation, no writes. While the loaders are stubs they return empty data.
 */

/** `qk.clientes.list(f)`. */
export async function getClientesPage(input: z.input<typeof ClientesFiltersSchema>): Promise<ClientesPageData> {
  const parsed = parseInput(ClientesFiltersSchema, input);
  return loadClientes(await requireCapabilityUser(), parsed);
}

/** `qk.clientes.potenciales(f)`. */
export async function getPotencialesPage(input: z.input<typeof PotencialesFiltersSchema>): Promise<PotencialesPageData> {
  const parsed = parseInput(PotencialesFiltersSchema, input);
  return loadPotenciales(await requireCapabilityUser(), parsed);
}

/** `qk.clientes.archivados(f)`. */
export async function getArchivadosPage(input: z.input<typeof ArchivadosFiltersSchema>): Promise<ArchivadosPageData> {
  const parsed = parseInput(ArchivadosFiltersSchema, input);
  return loadArchivados(await requireCapabilityUser(), parsed);
}

/** `qk.clientes.archivePreview(id)`. */
export async function getClienteArchivePreview(input: z.input<typeof ClienteIdInputSchema>): Promise<ClienteArchivePreview> {
  const parsed = parseInput(ClienteIdInputSchema, input);
  return loadClienteArchivePreview(await requireCapabilityUser(), parsed);
}

/** `qk.clientes.ficha(id)`. */
export async function getClienteFichaData(input: z.input<typeof ClienteIdInputSchema>): Promise<ClienteFicha | null> {
  const parsed = parseInput(ClienteIdInputSchema, input);
  return loadClienteFicha(await requireCapabilityUser(), parsed);
}

/** `qk.clientes.notas(id)`. */
export async function getClienteNotasData(input: z.input<typeof ClienteIdInputSchema>): Promise<ClienteNotasData> {
  const parsed = parseInput(ClienteIdInputSchema, input);
  return loadClienteNotas(await requireCapabilityUser(), parsed);
}
