import { queryOptions } from "@tanstack/react-query";

import { getTeamTimeOffPageData } from "@/lib/actions/page-data/vacations-team-actions";
import { STALE, qk } from "@/lib/query/keys";
import type { TeamTimeOffData } from "@/lib/vacations/team-time-off";

/** Prefix of every `qk.vacations.team(month)`: a decision refreshes all the months loaded. */
export const VACATIONS_TEAM_PREFIX = ["vacations", "team"] as const;

/** `qk.vacations.team(month)`: the team calendar and the approvers' queue of a month, 30 s stale. */
export const teamTimeOffOptions = (month: string) =>
  queryOptions<TeamTimeOffData>({
    queryKey: qk.vacations.team(month),
    queryFn: () => getTeamTimeOffPageData({ month }),
    staleTime: STALE.screen,
  });
