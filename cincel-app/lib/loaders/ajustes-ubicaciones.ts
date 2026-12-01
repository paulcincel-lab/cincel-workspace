import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { AJUSTES_SEGMENT_CAPABILITY } from "@/lib/auth/ajustes-segments";
import {
  getWorkLocationSettings,
  listUbicacionesPeople,
  listUbicacionesPositions,
  listWorkSites,
} from "@/lib/repositories/work-site-repository";
import type { AjustesUbicacionesPageData } from "@/lib/types/ajustes-ubicaciones";

/** Ajustes › Ubicaciones: `canManageTimeTracking` (the segment rule), else FORBIDDEN. */
export async function loadAjustesUbicaciones(user: AuthenticatedUser): Promise<AjustesUbicacionesPageData> {
  if (!AJUSTES_SEGMENT_CAPABILITY.ubicaciones(user)) throw new Error("FORBIDDEN: ajustes ubicaciones");
  const [settings, sites, people, positions] = await Promise.all([
    getWorkLocationSettings(),
    listWorkSites(),
    listUbicacionesPeople(),
    listUbicacionesPositions(),
  ]);
  return { settings, sites, people, positions };
}
