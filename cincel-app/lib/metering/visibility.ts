/**
 * `canSeeOwnUsage` (#1190): the one resolver the menu item, the page guard of
 * `/ajustes/mi-consumo` and the Server Action share, so the three cannot
 * disagree. Pure and client-safe.
 */
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { SYSTEM_ADMIN_ROLE } from "@/lib/data/roles";
import type { UsageVisibilityOverride, UsageVisibilityPolicy } from "@/lib/metering/types";

/**
 * The same rule for a role name (the admin preview "Así lo verá Ana Ruiz"
 * resolves it for any person): Administrador always can, "Nunca" beats the
 * role, "Siempre" beats "Nadie", and otherwise the mode decides.
 */
export function canSeeOwnUsageForRole(
  access: string | null | undefined,
  policy: UsageVisibilityPolicy,
  override: UsageVisibilityOverride,
): boolean {
  if (!access) return false;
  if (access === SYSTEM_ADMIN_ROLE) return true;
  if (override === "nunca") return false;
  if (override === "siempre") return true;
  switch (policy.mode) {
    case "todo_el_equipo":
      return true;
    case "por_rol":
      return policy.roles.includes(access);
    case "nadie":
    case "por_persona":
    default:
      // "Por persona" only admits the people marked "Siempre".
      return false;
  }
}

/**
 * Whether `user` may see their own usage under `policy` and their personal
 * `override`: "Nunca" beats the role, "Siempre" beats "Nadie", and
 * Administrador always can.
 */
export function canSeeOwnUsage(
  user: AuthenticatedUser | null,
  policy: UsageVisibilityPolicy,
  override: UsageVisibilityOverride,
): boolean {
  return canSeeOwnUsageForRole(user?.access ?? null, policy, override);
}
