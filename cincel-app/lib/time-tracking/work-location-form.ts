/**
 * Pure helpers of Ajustes › Ubicaciones (#1193): option copy, number parsing
 * and the count of changed settings. Client-safe.
 */
import type { WorkLocationSettings } from "@/lib/time-tracking/work-location-settings";

export const ASK_OPTIONS: Record<WorkLocationSettings["ask"], string> = {
  siempre: "Siempre",
  solo_si_cambia: "Solo si cambia",
  nunca: "Nunca",
};

export const VISIBILITY_OPTIONS: ReadonlyArray<{
  value: WorkLocationSettings["visibility"];
  label: string;
  description: string;
}> = [
  { value: "admin_direccion", label: "Administración y Dirección", description: "Solo ellos ven dónde trabaja cada persona." },
  { value: "lideres", label: "Líderes directos", description: "Además, cada líder ve al equipo que dirige." },
  {
    value: "equipo_en_oficina",
    label: "Todo el equipo",
    description: "Cualquier persona del equipo ve solo «en oficina» o «fuera», sin el detalle.",
  },
];

export const VERIFY_PRIVACY_NOTE =
  "Se compara la ubicación del navegador con el radio del sitio, solo si la persona lo acepta. Guardamos únicamente «dentro», «fuera» o «sin verificar»: nunca sus coordenadas.";

/** How many settings differ between the saved policy and the draft (the save bar's count). */
export function changedPolicyCount(saved: WorkLocationSettings, draft: WorkLocationSettings): number {
  const pairs: Array<[unknown, unknown]> = [
    [saved.ask, draft.ask],
    [saved.allowChange, draft.allowChange],
    [saved.verify.enabled, draft.verify.enabled],
    [saved.verify.requireForOficinaObra, draft.verify.requireForOficinaObra],
    [saved.visibility, draft.visibility],
    [saved.useProjectAddressAsSite, draft.useProjectAddressAsSite],
  ];
  return pairs.filter(([a, b]) => a !== b).length;
}

/** A number typed in a text field; empty is null, anything else that is not a finite number is `undefined` (invalid). */
export function parseOptionalNumber(text: string): number | null | undefined {
  const trimmed = text.trim().replace(",", ".");
  if (trimmed === "") return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : undefined;
}

/** Radius of a site in meters: a whole number from 10 to 5000, else `undefined`. */
export function parseRadius(text: string): number | undefined {
  const value = parseOptionalNumber(text);
  if (value === null || value === undefined || !Number.isInteger(value) || value < 10 || value > 5000) return undefined;
  return value;
}

/** Home office days per week: empty (no limit) or a whole number from 0 to 7, else `undefined`. */
export function parseHomeDays(text: string): number | null | undefined {
  const value = parseOptionalNumber(text);
  if (value === undefined || value === null) return value;
  return Number.isInteger(value) && value >= 0 && value <= 7 ? value : undefined;
}
