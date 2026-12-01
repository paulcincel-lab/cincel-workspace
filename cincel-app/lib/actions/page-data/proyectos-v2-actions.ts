"use server";

import { z } from "zod";

import { requireCapabilityUser } from "@/lib/auth/session";
import {
  loadPortfolioTrend,
  loadProspectos,
  loadProyectoFotos,
  loadProyectosCounts,
  loadTerminados,
} from "@/lib/loaders/proyectos-v2";
import type {
  PortfolioTrend,
  ProspectosPageData,
  ProyectoFotosData,
  SectionCounts,
  TerminadosPageData,
} from "@/lib/types/proyectos-v2";
import { UuidSchema, parseInput } from "@/lib/validation/project-flow";

/**
 * Proyectos v2 page-data reads (#1197). Each one parses its input, requires a
 * staff session (a guest gets FORBIDDEN) and hands the viewer to its loader in
 * `lib/loaders/proyectos-v2.ts`, which re-checks the capability. Read-only: no
 * revalidation, no writes. While the loaders are stubs they return empty data.
 */

const EmptyInput = z.object({});
const ProspectosInput = z.object({
  q: z.string().max(200),
  stage: z.enum(["en_revision", "propuesta_enviada", "seguimiento"]).nullable(),
  responsable: UuidSchema.nullable().optional(),
});
const TerminadosInput = z.object({
  q: z.string().max(200),
  responsable: UuidSchema.nullable(),
  incluirCancelados: z.boolean(),
  cursor: z.string().max(200).nullable().optional(),
});
const FotosInput = z.object({ id: UuidSchema });

/** `qk.proyectos.counts()`. */
export async function getProyectosCounts(input: z.input<typeof EmptyInput> = {}): Promise<SectionCounts> {
  parseInput(EmptyInput, input);
  return loadProyectosCounts(await requireCapabilityUser());
}

/** `qk.proyectos.trend()`. */
export async function getProyectosTrend(input: z.input<typeof EmptyInput> = {}): Promise<PortfolioTrend> {
  parseInput(EmptyInput, input);
  return loadPortfolioTrend(await requireCapabilityUser());
}

/** `qk.proyectos.prospectos(f)`. */
export async function getProspectosPage(input: z.input<typeof ProspectosInput>): Promise<ProspectosPageData> {
  const parsed = parseInput(ProspectosInput, input);
  return loadProspectos(await requireCapabilityUser(), parsed);
}

/** `qk.proyectos.terminados(f)`. */
export async function getTerminadosPage(input: z.input<typeof TerminadosInput>): Promise<TerminadosPageData> {
  const parsed = parseInput(TerminadosInput, input);
  return loadTerminados(await requireCapabilityUser(), parsed);
}

/** `qk.proyectos.fotos(id)`. */
export async function getProyectoFotos(input: z.input<typeof FotosInput>): Promise<ProyectoFotosData> {
  const parsed = parseInput(FotosInput, input);
  return loadProyectoFotos(await requireCapabilityUser(), parsed);
}
