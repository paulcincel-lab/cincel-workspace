/**
 * Page data of Ajustes › Administración › Ubicaciones (#1193). Plain types,
 * client-safe.
 */
import type { WorkLocationSettings } from "@/lib/time-tracking/work-location-settings";
import type { StaffWorkDefaults, WorkSite } from "@/lib/types/work-location";

export type UbicacionesPosition = { id: string; name: string };

/** One active person of the defaults table. */
export type UbicacionesPerson = {
  staffId: string;
  name: string;
  positionIds: string[];
  defaults: StaffWorkDefaults | null;
};

export type AjustesUbicacionesPageData = {
  settings: WorkLocationSettings;
  /** Company offices, then the obras taken from Proyectos. */
  sites: WorkSite[];
  people: UbicacionesPerson[];
  positions: UbicacionesPosition[];
};
