/**
 * Texts of the Personas overview (#1280): pure, shared by the cards, the list
 * and the tests. Numbers in es-MX.
 */
import type { PersonaCardData } from "@/lib/types/talentos-v2";

const NUMBER = new Intl.NumberFormat("es-MX");

export function formatCount(value: number): string {
  return NUMBER.format(value);
}

/** "1 proyecto" / "3 proyectos". */
export function projectsText(count: number): string {
  return `${formatCount(count)} ${count === 1 ? "proyecto" : "proyectos"}`;
}

/** "Carga 80 %" (accessible name of the carga), or null when the person has no capacity. */
export function cargaLabel(person: Pick<PersonaCardData, "name" | "loadPct">): string | null {
  return person.loadPct === null ? null : `Carga de ${person.name}: ${formatCount(person.loadPct)} %`;
}

/** The visible carga, "80 %". */
export function cargaText(loadPct: number): string {
  return `${formatCount(loadPct)} %`;
}

/** Accessible summary of the Activos ring. */
export function activosSummary(activos: number, enVacaciones: number): string {
  return `Activos ${formatCount(activos)}, en vacaciones ${formatCount(enVacaciones)}`;
}
