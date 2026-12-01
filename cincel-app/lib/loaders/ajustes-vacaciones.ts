import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { AJUSTES_SEGMENT_CAPABILITY } from "@/lib/auth/ajustes-segments";
import type { AjustesVacacionesPageData } from "@/lib/types/vacation-policy";
import { loadVacacionesPageData } from "@/lib/vacations/policy-reads";

/** Ajustes › Vacaciones: `canDecideVacations` (the segment rule), else FORBIDDEN. */
export async function loadAjustesVacaciones(user: AuthenticatedUser): Promise<AjustesVacacionesPageData> {
  if (!AJUSTES_SEGMENT_CAPABILITY.vacaciones(user)) throw new Error("FORBIDDEN: ajustes vacaciones");
  return loadVacacionesPageData();
}
