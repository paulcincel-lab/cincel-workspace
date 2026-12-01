/**
 * Server read of `app_settings('work_location')` (#1193): the policy of the
 * start of the jornada, the browser check and the change during the day.
 * Falls back to the defaults (nothing asked, nothing verified) when the row
 * is missing, invalid or unreadable.
 */
import { cache } from "react";

import {
  DEFAULT_WORK_LOCATION_SETTINGS,
  StoredWorkLocationSettingsSchema,
  WORK_LOCATION_SETTING_KEY,
  type WorkLocationSettings,
} from "@/lib/time-tracking/work-location-settings";

/** The stored settings, or null when the value is missing or does not parse. */
export function parseStoredWorkLocationSettings(raw: string | null): WorkLocationSettings | null {
  if (raw === null) return null;
  try {
    const result = StoredWorkLocationSettingsSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data.data : null;
  } catch {
    return null;
  }
}

/** The stored settings, or the defaults. Per-request cache. */
export const getWorkLocationSettings = cache(async function getWorkLocationSettings(): Promise<WorkLocationSettings> {
  try {
    const { getAppSetting } = await import("@/lib/repositories/app-settings-repository");
    return parseStoredWorkLocationSettings(await getAppSetting(WORK_LOCATION_SETTING_KEY)) ?? DEFAULT_WORK_LOCATION_SETTINGS;
  } catch (error) {
    console.error("[work-location] could not read the settings", error);
    return DEFAULT_WORK_LOCATION_SETTINGS;
  }
});
