/**
 * Capabilities of the Ajustes › Organización segments (redesign FE §3.8, §8;
 * BE §12.2). One rule per segment, shared by the server segment guards in
 * `app/(staff)/ajustes/(admin)/<segment>/layout.tsx` and by `AjustesNav`, so a
 * nav item is shown exactly when its page opens. Client-safe (no server-only
 * imports): client gating mirrors the rules for rendering only.
 */
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { PERSONAS_V2_ENABLED } from "@/lib/personas-v2/flags";
import {
  canManageAppearance,
  canManageGeneralSettings,
  canDecideVacations,
  canManagePeople,
  canManageTimeTracking,
  canViewBilling,
  canViewTeamHours,
  canViewUsage,
} from "@/lib/auth/permissions";

export type AjustesAdminSegment =
  | "general"
  | "tema"
  | "menu"
  | "horario"
  | "ubicaciones"
  | "vacaciones"
  | "etapas"
  | "flujos"
  | "puestos"
  | "prestaciones"
  | "estatus"
  | "permisos"
  | "monday"
  | "google"
  | "facturacion"
  | "eliminados"
  | "consumo";

export const AJUSTES_ADMIN_SEGMENTS: readonly AjustesAdminSegment[] = [
  "general",
  "tema",
  "menu",
  "horario",
  "ubicaciones",
  "vacaciones",
  "etapas",
  "flujos",
  "puestos",
  "prestaciones",
  "estatus",
  "permisos",
  "monday",
  "google",
  "facturacion",
  "eliminados",
  "consumo",
];

export type AjustesSegmentCapability = (user: AuthenticatedUser) => boolean;

/** Today's rule of the legacy `/configuracion` pages: access "Administrador". */
export function isSettingsAdministrator(user: AuthenticatedUser | null): boolean {
  return user?.access === "Administrador";
}

/**
 * Project Flow's settings pages ("Etapas y fases", "Puestos", FE §21.2). They
 * exist on this branch (`app/configuracion/etapas`, `app/configuracion/puestos`);
 * a page set to false 404s under `/ajustes` and is hidden from `AjustesNav`.
 */
export const PROJECT_FLOW_SETTINGS_PAGES: Readonly<Record<"etapas" | "puestos", boolean>> = {
  etapas: true,
  puestos: true,
};

/** The capability that guards each segment (and shows its nav item). */
export const AJUSTES_SEGMENT_CAPABILITY: Readonly<Record<AjustesAdminSegment, AjustesSegmentCapability>> = {
  general: (user) => canManageGeneralSettings(user),
  tema: (user) => canManageAppearance(user),
  // The settings sections need canManageTimeTracking and the report canViewTeamHours;
  // the segment admits either and each section checks its own capability.
  // Ajustes › Menú: which menu elements are visible to everyone; administrators only.
  menu: (user) => isSettingsAdministrator(user),
  horario: (user) => canManageTimeTracking(user) || canViewTeamHours(user),
  // Ajustes › Ubicaciones (#1193): sites, rules, defaults and privacy of the work location; Administrador, like Control de horario settings.
  ubicaciones: (user) => canManageTimeTracking(user),
  // Ajustes › Vacaciones (#1192): the same people who decide vacations.
  vacaciones: (user) => canDecideVacations(user),
  etapas: (user) => PROJECT_FLOW_SETTINGS_PAGES.etapas && isSettingsAdministrator(user),
  // Ajustes › Flujos: same rule as Etapas y fases (it edits how those etapas chain).
  flujos: (user) => PROJECT_FLOW_SETTINGS_PAGES.etapas && isSettingsAdministrator(user),
  puestos: (user) => PROJECT_FLOW_SETTINGS_PAGES.puestos && isSettingsAdministrator(user),
  // Ajustes › Prestaciones (#1286, D15): the Bienestar Cincel catalog; `canManagePeople`, behind the Talentos v2 flag.
  prestaciones: (user) => PERSONAS_V2_ENABLED && canManagePeople(user),
  estatus: (user) => isSettingsAdministrator(user),
  permisos: (user) => isSettingsAdministrator(user),
  monday: (user) => isSettingsAdministrator(user),
  google: (user) => isSettingsAdministrator(user),
  // Ajustes › Facturación (#1188): `canViewBilling`, Administrador by default.
  facturacion: (user) => canViewBilling(user),
  // "Proyectos eliminados" (#1050): restore within 30 days, admins only.
  eliminados: (user) => isSettingsAdministrator(user),
  // Ajustes › Consumo (#1189): usage metering, `canViewUsage` (Administrador by default).
  consumo: (user) => canViewUsage(user),
};

export type AjustesVisibleSegments = Readonly<Record<AjustesAdminSegment, boolean>>;

/** Which Organización segments the viewer may open (all false without a user). */
export function resolveAjustesSegments(user: AuthenticatedUser | null): AjustesVisibleSegments {
  const out = {} as Record<AjustesAdminSegment, boolean>;
  for (const segment of AJUSTES_ADMIN_SEGMENTS) {
    out[segment] = user ? AJUSTES_SEGMENT_CAPABILITY[segment](user) : false;
  }
  return out;
}
