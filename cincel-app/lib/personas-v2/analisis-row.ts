import type { PersonaAnalisis } from "@/lib/types/talentos-v2";

/** The stored columns of `staff_analysis` the card needs. */
export type StaffAnalysisRow = {
  summary: string | null;
  destacaEn: PersonaAnalisis["destacaEn"];
  entregaVsPlanDays: number | null;
  ratingAverage: number | null;
  ratingCount: number | null;
  mejoresComentarios: string[] | null;
  computedAt: Date | null;
};

/** A `staff_analysis` row as the card's data; a row with nothing to show is null. */
export function analisisFromRow(row: StaffAnalysisRow): PersonaAnalisis | null {
  const calificacionClientes =
    row.ratingAverage !== null && row.ratingCount !== null && row.ratingCount > 0
      ? { average: Number(row.ratingAverage), count: row.ratingCount }
      : null;
  const analisis: PersonaAnalisis = {
    summary: row.summary,
    destacaEn: row.destacaEn,
    entregaVsPlanDays: row.entregaVsPlanDays === null ? null : Number(row.entregaVsPlanDays),
    calificacionClientes,
    mejoresComentarios: row.mejoresComentarios ?? [],
    computedAt: row.computedAt ? row.computedAt.toISOString() : null,
  };
  const empty = !analisis.destacaEn && analisis.entregaVsPlanDays === null && !calificacionClientes && analisis.mejoresComentarios.length === 0;
  return empty ? null : analisis;
}
