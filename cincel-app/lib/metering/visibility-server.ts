import "server-only";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { DEFAULT_USAGE_VISIBILITY, StoredUsageVisibilitySchema, USAGE_VISIBILITY_SETTING_KEY } from "@/lib/metering/schemas";
import type { UsageVisibilityOverride, UsageVisibilityPolicy } from "@/lib/metering/types";
import { canSeeOwnUsage } from "@/lib/metering/visibility";
import { normalizeUsageVisibilityPolicy } from "@/lib/metering/visibility-settings";
import * as appSettingsRepository from "@/lib/repositories/app-settings-repository";
import { getUsageVisibilityOverride } from "@/lib/repositories/metering-repository";

/** `app_settings('usage_visibility')`; the default ("Nadie") when missing or malformed. */
export async function getUsageVisibilityPolicy(): Promise<UsageVisibilityPolicy> {
  const raw = await appSettingsRepository.getAppSetting(USAGE_VISIBILITY_SETTING_KEY);
  if (!raw) return { ...DEFAULT_USAGE_VISIBILITY, roles: [...DEFAULT_USAGE_VISIBILITY.roles] };
  try {
    const parsed = StoredUsageVisibilitySchema.safeParse(JSON.parse(raw));
    if (parsed.success) return normalizeUsageVisibilityPolicy(parsed.data.data);
  } catch {
    // Malformed JSON: fall through to the default.
  }
  return { ...DEFAULT_USAGE_VISIBILITY, roles: [...DEFAULT_USAGE_VISIBILITY.roles] };
}

export async function writeUsageVisibilityPolicy(policy: UsageVisibilityPolicy): Promise<void> {
  await appSettingsRepository.setAppSetting(
    USAGE_VISIBILITY_SETTING_KEY,
    JSON.stringify({ version: 1, data: normalizeUsageVisibilityPolicy(policy) }),
  );
}

export type OwnUsageAccess = {
  allowed: boolean;
  policy: UsageVisibilityPolicy;
  override: UsageVisibilityOverride;
};

/**
 * The policy and the person's override resolved with `canSeeOwnUsage`: the
 * menu item (Ajustes layout), the page guard and the action all call this.
 */
export async function resolveOwnUsageAccess(user: AuthenticatedUser): Promise<OwnUsageAccess> {
  const [policy, override] = await Promise.all([getUsageVisibilityPolicy(), getUsageVisibilityOverride(user.member.id)]);
  return { allowed: canSeeOwnUsage(user, policy, override), policy, override };
}
