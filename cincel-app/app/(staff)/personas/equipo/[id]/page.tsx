import { notFound } from "next/navigation";

import { PersonaDetailScreen } from "@/components/personas/PersonaDetail";
import { PersonaPerfilPage } from "@/components/talentos/PersonaPerfilPage";
import { canDecideVacations } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { PERSONAS_V2_ENABLED } from "@/lib/personas-v2/flags";
import { Hydrate } from "@/lib/query/hydrate";
import { STALE, qk } from "@/lib/query/keys";
import {
  personaAnalisisOptions,
  personaBienestarOptions,
  personaExperienciaOptions,
  personaPerfilOptions,
  personaReviewsOptions,
  personaSkillsOptions,
} from "@/lib/query/options/talentos-v2";
import { getQueryClient, prefetch } from "@/lib/query/server";
import { PersonaIdInputSchema } from "@/lib/validation/talentos-v2";

import { loadPersonaDetail } from "./load-persona-detail";

/**
 * `/personas/equipo/[id]` (redesign FE §3.6): Persona detalle in the new
 * shell. Fetches `personas.detail(id)` with its loader (Query Migration 6),
 * which strips hours and admin data the viewer may not see, and hands it to
 * the client cache; a missing or hidden person is the not-found state.
 * Behind `PERSONAS_V2_ENABLED` it is the worker profile of the slides
 * (`PersonaPerfilPage`, #1282): `qk.personas.perfil(id)` is awaited (a missing
 * person is not-found), the cards' reads stream in.
 */
export default async function PersonaDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireCapabilityUser();
  const qc = getQueryClient();
  if (PERSONAS_V2_ENABLED) {
    const { loadPersonaAnalisis, loadPersonaBienestar, loadPersonaExperiencia, loadPersonaPerfil, loadPersonaReviews, loadPersonaSkills } =
      await import("@/lib/loaders/talentos-v2");
    if (!PersonaIdInputSchema.safeParse({ id }).success) notFound();
    // A viewer without access to the team gets the same not-found state as a missing person.
    const perfil = await qc
      .fetchQuery({ ...personaPerfilOptions(id), queryFn: () => loadPersonaPerfil(user, { id }) })
      .catch(() => null);
    if (!perfil) notFound();
    void prefetch(qc, personaSkillsOptions(id), () => loadPersonaSkills(user, { id }));
    void prefetch(qc, personaExperienciaOptions(id), () => loadPersonaExperiencia(user, { id }));
    void prefetch(qc, personaAnalisisOptions(id), () => loadPersonaAnalisis(user, { id }));
    void prefetch(qc, personaBienestarOptions(id), () => loadPersonaBienestar(user, { id }));
    void prefetch(qc, personaReviewsOptions(id), () => loadPersonaReviews(user, { id }));
    void qc.prefetchQuery({
      queryKey: qk.personas.detail(id),
      queryFn: () => loadPersonaDetail(user, id),
      staleTime: STALE.screen,
    });
    return (
      <Hydrate qc={qc}>
        <PersonaPerfilPage staffId={id} isSelf={user.member.id === id} canDecideVacations={canDecideVacations(user)} />
      </Hydrate>
    );
  }
  const detail = await qc.fetchQuery({
    queryKey: qk.personas.detail(id),
    queryFn: () => loadPersonaDetail(user, id),
    staleTime: STALE.screen,
  });
  if (!detail) notFound();
  return (
    <Hydrate qc={qc}>
      <PersonaDetailScreen staffId={id} />
    </Hydrate>
  );
}
