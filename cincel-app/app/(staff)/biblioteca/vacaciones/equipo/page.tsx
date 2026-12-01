import { TeamTimeOffClient } from "@/components/biblioteca/TeamTimeOffClient";
import { currentMonth } from "@/components/biblioteca/vacation-format";
import { requireBibliotecaViewer } from "@/lib/biblioteca/load";
import { loadTeamTimeOffPageData } from "@/lib/loaders/vacations-team";
import { Hydrate } from "@/lib/query/hydrate";
import { teamTimeOffOptions } from "@/lib/query/options/vacations-team";
import { getQueryClient, prefetch } from "@/lib/query/server";
import { MonthSchema } from "@/lib/validation/redesign";

/**
 * `/biblioteca/vacaciones/equipo`: Tiempo libre del equipo. The month comes
 * from `?mes=YYYY-MM` (this month when missing or not valid). The loader runs
 * on the server and seeds `vacations.team(month)`; the queue is empty and the
 * absence types are null for a viewer who may not see them (the loader strips
 * them, not the component).
 */
export default async function TeamTimeOffPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const user = await requireBibliotecaViewer();
  const { mes } = await searchParams;
  const parsed = MonthSchema.safeParse(Array.isArray(mes) ? mes[0] : mes);
  const month = parsed.success ? parsed.data : currentMonth();

  const qc = getQueryClient();
  await prefetch(qc, teamTimeOffOptions(month), () => loadTeamTimeOffPageData(user, { month }));

  return (
    <Hydrate qc={qc}>
      <TeamTimeOffClient month={month} />
    </Hydrate>
  );
}
