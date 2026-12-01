/**
 * `app_settings('work_location')` (#1193): whether to ask for the location,
 * whether it can change during the day, the optional browser check and who
 * sees others' locations, as zod-validated JSON (`{ version: 1, data }`).
 * Plain module, client-safe.
 */
import { z } from "zod";

import { versionedSetting } from "@/lib/validation/redesign";

export const WORK_LOCATION_SETTING_KEY = "work_location";

export const WorkLocationSettingsSchema = z.object({
  /** Ask "¿Dónde trabajas hoy?": siempre, solo si cambia o nunca. */
  ask: z.enum(["siempre", "solo_si_cambia", "nunca"]),
  /** "Cambiar ubicación" is available during the jornada. */
  allowChange: z.boolean(),
  verify: z.object({
    /** The optional browser check against the site's radius; off by default. */
    enabled: z.boolean(),
    /** Require it for Oficina and Obra. */
    requireForOficinaObra: z.boolean(),
  }),
  /** Who sees others' locations: administración y Dirección, direct leads, or the whole team ("en oficina / fuera" only). */
  visibility: z.enum(["admin_direccion", "lideres", "equipo_en_oficina"]),
  /** "Usar la dirección del proyecto como sitio de obra". */
  useProjectAddressAsSite: z.boolean(),
});

export type WorkLocationSettings = z.infer<typeof WorkLocationSettingsSchema>;

export const StoredWorkLocationSettingsSchema = versionedSetting(WorkLocationSettingsSchema);

/** Nothing is asked and nothing is verified until an admin turns it on. */
export const DEFAULT_WORK_LOCATION_SETTINGS: WorkLocationSettings = {
  ask: "nunca",
  allowChange: true,
  verify: { enabled: false, requireForOficinaObra: false },
  visibility: "admin_direccion",
  useProjectAddressAsSite: true,
};
