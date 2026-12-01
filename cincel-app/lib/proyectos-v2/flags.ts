/**
 * Proyectos v2 flags. Each phase flips its own; Phase 7 turns them on and
 * removes them. Plain constants, client-safe. All off: nothing user-visible
 * changes until the performance gate (#1218) has run.
 */

/** Phase 3: the section tabs, KPI tiles and trend above the list; En proceso and Terminados. */
export const PROYECTOS_SECCIONES_ENABLED = false;

/** Phase 4: the Prospectos section. */
export const PROSPECTOS_ENABLED = false;

/** Phase 5: the new Resumen (photos, key facts, client and team, activity). */
export const RESUMEN_V2_ENABLED = false;

/** Phase 6: the Nuevo proyecto page (`/proyectos/nuevo`). */
export const NUEVO_PROYECTO_V2_ENABLED = false;

/** Phase 2: the desktop top bar. */
export const TOPBAR_ENABLED = false;
