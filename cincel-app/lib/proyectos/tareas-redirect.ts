import { toTareasSearch, type TareasQuery } from "@/lib/tareas/query";

type SearchParamValue = string | string[] | undefined;

function first(value: SearchParamValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Where the old `/proyectos/[id]/tareas?estado=&responsable=&q=` goes: `/tareas` filtered by the project. `estado`
 * maps to the equivalent filter (abiertas → `mostrar=abiertas`, vencidas → `mostrar=en_retraso`, completadas →
 * `estado=completado`); `responsable` (a staff id) and `q` carry over. "Sin asignar" has no `/tareas` filter.
 */
export function projectTareasRedirectHref(projectId: string, sp: Record<string, SearchParamValue> = {}): string {
  const estado = first(sp.estado);
  const responsable = first(sp.responsable)?.trim();
  const q = first(sp.q)?.trim();
  const patch: Partial<TareasQuery> = {
    proyecto: projectId,
    ...(estado === "abiertas" ? { mostrar: "abiertas" as const } : {}),
    ...(estado === "vencidas" ? { mostrar: "en_retraso" as const } : {}),
    ...(estado === "completadas" ? { estado: "completado" } : {}),
    ...(responsable && responsable !== "sin" ? { responsable } : {}),
    ...(q ? { q } : {}),
  };
  return `/tareas${toTareasSearch(patch)}`;
}
