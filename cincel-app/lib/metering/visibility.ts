/**
 * `canSeeOwnUsage` (#1190): the one resolver the menu item, the page guard of
 * `/ajustes/mi-consumo` and the Server Action share, so the three cannot
 * disagree. Pure and client-safe.
 */
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import type { UsageVisibilityOverride, UsageVisibilityPolicy } from "@/lib/metering/types";
import { stubDefault } from "@/lib/stubs";

/**
 * Whether `user` may see their own usage under `policy` and their personal
 * `override`: "Nunca" beats the role, "Siempre" beats "Nadie", and
 * Administrador always can.
 *
 * Stub (#1190 owns the body): nobody can, which is the "Nadie" default.
 */
export function canSeeOwnUsage(
  user: AuthenticatedUser | null,
  policy: UsageVisibilityPolicy,
  override: UsageVisibilityOverride,
): boolean {
  return stubDefault(false, user, policy, override);
}
