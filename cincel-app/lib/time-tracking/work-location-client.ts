/**
 * Browser side of the work location (#1193): the remembered answer and the
 * optional location check. Client-only helpers, every storage access wrapped
 * (private windows and blocked storage must not break the clock).
 *
 * The check asks the browser for a position only when the admin turned it on,
 * for Oficina and Obra, and uses it against the site's radius right here: the
 * coordinates are never stored or sent, only `dentro | fuera | sin_verificar`.
 */
import { verifyAgainstSite } from "@/lib/time-tracking/work-location";
import { WORK_LOCATION_KINDS, type LocationVerification, type WorkLocationChoice, type WorkSite } from "@/lib/types/work-location";

/** `localStorage` key of "Recordar mi elección". */
export const REMEMBERED_LOCATION_KEY = "cincel.workLocation.remembered";

/** The remembered answer (without any verification result), or null. */
export function readRememberedChoice(): WorkLocationChoice | null {
  try {
    const raw = window.localStorage.getItem(REMEMBERED_LOCATION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<WorkLocationChoice> | null;
    if (!value || !WORK_LOCATION_KINDS.includes(value.kind as WorkLocationChoice["kind"])) return null;
    return {
      kind: value.kind as WorkLocationChoice["kind"],
      siteId: typeof value.siteId === "string" ? value.siteId : null,
      projectId: typeof value.projectId === "string" ? value.projectId : null,
      otherLabel: typeof value.otherLabel === "string" ? value.otherLabel : null,
    };
  } catch {
    return null;
  }
}

/** Remembers the answer for tomorrow, or forgets it when `choice` is null. */
export function writeRememberedChoice(choice: WorkLocationChoice | null): void {
  try {
    if (!choice) {
      window.localStorage.removeItem(REMEMBERED_LOCATION_KEY);
      return;
    }
    const { kind, siteId = null, projectId = null, otherLabel = null } = choice;
    window.localStorage.setItem(REMEMBERED_LOCATION_KEY, JSON.stringify({ kind, siteId, projectId, otherLabel }));
  } catch {
    // Nothing to do: the next day just asks again.
  }
}

/** Whether the browser check applies to this answer: Oficina or Obra, with the admin's switch on. */
export function needsBrowserCheck(kind: WorkLocationChoice["kind"], verifyEnabled: boolean): boolean {
  return verifyEnabled && (kind === "oficina" || kind === "obra");
}

const POSITION_TIMEOUT_MS = 8_000;

function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: POSITION_TIMEOUT_MS, maximumAge: 60_000 },
    );
  });
}

/**
 * Compares the browser's position with the site's radius and returns only the
 * result. `sin_verificar` when the site has no coordinates, the person
 * refuses or the browser cannot tell.
 */
export async function verifyBrowserLocation(
  site: Pick<WorkSite, "lat" | "lng" | "radiusM"> | null | undefined,
): Promise<LocationVerification> {
  if (!site || site.lat === null || site.lng === null) return "sin_verificar";
  const position = await currentPosition();
  return position ? verifyAgainstSite(position, site) : "sin_verificar";
}
