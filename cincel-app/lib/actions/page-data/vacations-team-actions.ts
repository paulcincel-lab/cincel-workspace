"use server";

import { z } from "zod";

import { requireCapabilityUser } from "@/lib/auth/session";
import { loadTeamTimeOffPageData } from "@/lib/loaders/vacations-team";
import type { TeamTimeOffData } from "@/lib/vacations/team-time-off";
import { MonthSchema, parseInput } from "@/lib/validation/redesign";

const TeamTimeOffInput = z.object({ month: MonthSchema.optional() });

/**
 * `qk.vacations.team(month)`: Tiempo libre del equipo, the calendar and (for
 * `canDecideVacations`) the queue of requests waiting for a decision. The
 * absence type is returned only to the requester and to deciders. Auth:
 * staff. Read-only.
 */
export async function getTeamTimeOffPageData(input: z.input<typeof TeamTimeOffInput>): Promise<TeamTimeOffData> {
  const parsed = parseInput(TeamTimeOffInput, input);
  return loadTeamTimeOffPageData(await requireCapabilityUser(), parsed);
}
