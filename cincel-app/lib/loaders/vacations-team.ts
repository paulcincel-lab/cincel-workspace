import "server-only";

import { currentMonth } from "@/components/biblioteca/vacation-format";
import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { readTeamTimeOff } from "@/lib/vacations/team-time-off-reads";
import type { TeamTimeOffData } from "@/lib/vacations/team-time-off";

/**
 * Tiempo libre del equipo loader: `getTeamTimeOffPageData` calls it after the
 * session check and the server page calls it directly. `month` defaults to
 * this month in Mexico City.
 */
export async function loadTeamTimeOffPageData(
  user: AuthenticatedUser,
  input: { month?: string | undefined },
  now: Date = new Date(),
): Promise<TeamTimeOffData> {
  return readTeamTimeOff(user, input.month ?? currentMonth(now));
}
