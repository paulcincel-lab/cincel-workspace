import "server-only";

import { and, eq, exists, inArray, isNull, or, sql } from "drizzle-orm";

import type { AuthenticatedUser } from "@/lib/auth/auth-service";
import { canManagePeople, resolveProjectsCapabilities, resolveTeamCapabilities } from "@/lib/auth/permissions";
import { db } from "@/lib/db/client";
import { projectMembers, projects, staff, staffAnalysis, staffProfiles, staffSkills } from "@/lib/db/schema";
import { localIsoDate } from "@/lib/people/aggregates";
import { getStaffPhotoUrl } from "@/lib/profile-photo/photo-url";
import {
  asContractType,
  birthdayDayMonth,
  buildCan,
  buildPrivateData,
  buildVacaciones,
  canSeePersonalData,
  nextAbsence,
} from "@/lib/personas-v2/perfil";
import { buildSkillSuggestions } from "@/lib/personas-v2/skills";
import { listStaffSkills, listTeamSkillLabels } from "@/lib/repositories/staff-skills-repository";
import { buildExperiencia, EXPERIENCIA_MAX, EXPERIENCIA_STATUSES, type ExperienciaProjectRow } from "@/lib/personas-v2/experiencia";
import { buildPersonasOverview, type OverviewPerson } from "@/lib/personas-v2/overview";
import { puestoOf } from "@/lib/personas/team";
import * as peopleRepository from "@/lib/repositories/people-repository";
import { listStaff } from "@/lib/repositories/staff-repository";
import * as workflowsRepository from "@/lib/repositories/workflows-repository";
import { getTimeTrackingSettings, TIME_TRACKING_TIME_ZONE } from "@/lib/time-tracking/settings";
import { canSeeAdminData } from "@/lib/etapas/compat";
import { approvedAbsences } from "@/lib/vacations/approved-absences";
import { listHolidays, listLedgerEntries } from "@/lib/repositories/vacation-ledger-repository";
import { getVacationPolicy } from "@/lib/repositories/vacation-policy-repository";
import { loadPersonBalances } from "@/lib/vacations/person-balances";
import { vacationsToday } from "@/lib/vacations/reads";
import { countVacationDays } from "@/lib/vacations/working-days";
import { analisisFromRow } from "@/lib/personas-v2/analisis-row";
import { listBenefits, listStaffBenefits, staffExists } from "@/lib/repositories/benefits-repository";
import * as performanceReviewsRepository from "@/lib/repositories/performance-reviews-repository";
import { resolveReviewAccess } from "@/lib/talentos-v2/reviews";
import type {
  BeneficiosCatalogData,
  PersonaAnalisis,
  PersonaBienestarData,
  PersonaExperienciaData,
  PersonaPerfil,
  PersonaReviewsData,
  PersonaSkillsData,
  PersonasOverview,
  PersonasOverviewFilters,
} from "@/lib/types/talentos-v2";

/**
 * Talentos v2 loaders (#1278): `(user, input) => data`, called by the
 * page-data actions in `lib/actions/page-data/talentos-v2-actions.ts` and by a
 * server prefetch under the same keys. Stubs: reads return safe empty defaults
 * and never throw; #1279 (overview), #1281 (perfil), #1283 (habilidades),
 * #1284 (experiencia), #1285 (análisis), #1286 (bienestar) and #1287
 * (evaluaciones) own the bodies. The real ones enforce D13 (personal data only
 * for `canManagePeople` and the person), D14 (the análisis for `canManagePeople`,
 * the leader and the person) and D16 (a person sees their own evaluaciones).
 */

/**
 * `qk.personas.overview(f)`: KPIs by área, Activos and En vacaciones, and the
 * cards (#1279, D12). `team.canViewTeam`, else FORBIDDEN. Reads in two
 * rounds: the active staff with puestos and fases, then in parallel open
 * tasks, active projects, photos, today's approved absences, the etapa order
 * and (only with a text filter) the habilidades. The área of a person is the
 * etapa of their first candidate fase. Only a yes/no for the absence leaves
 * here, never its kind. Admin tasks count in the load only with `canSeeAdminData`.
 */
export async function loadPersonasOverview(user: AuthenticatedUser, filters: PersonasOverviewFilters): Promise<PersonasOverview> {
  if (!resolveTeamCapabilities(user).canViewTeam) throw new Error("FORBIDDEN");
  const staff = (await listStaff()).filter((member) => member.active);
  const ids = staff.map((member) => member.id);
  if (ids.length === 0) return { total: 0, areas: [], activos: 0, enVacaciones: 0, cards: [] };

  const today = localIsoDate(new Date(), TIME_TRACKING_TIME_ZONE);
  const q = filters.q.trim();
  const [tasks, projects, photos, absences, etapas, skillRows] = await Promise.all([
    peopleRepository.listAssignedOpenTasks(ids, { includeAdmin: canSeeAdminData(user) }),
    peopleRepository.listActiveProjectsByStaff(ids),
    peopleRepository.staffIdsWithPhoto(ids),
    approvedAbsences(db, { from: today, to: today, staffIds: ids }),
    workflowsRepository.listEtapasNav().catch(() => []),
    q === ""
      ? Promise.resolve([] as { staffId: string; label: string }[])
      : db
          .select({ staffId: staffSkills.staffId, label: staffSkills.label })
          .from(staffSkills)
          .where(inArray(staffSkills.staffId, ids)),
  ]);

  const away = new Set(absences.map((row) => row.staffId));
  const skillsByStaff = new Map<string, string[]>();
  for (const row of skillRows) skillsByStaff.set(row.staffId, [...(skillsByStaff.get(row.staffId) ?? []), row.label]);

  const people: OverviewPerson[] = staff.map((member) => ({
    id: member.id,
    name: [member.name, member.lastName].map((part) => part?.trim()).filter(Boolean).join(" ") || member.email || "",
    email: member.email?.trim() || null,
    puesto: puestoOf(member),
    area: member.candidatePhases?.[0]?.workflowName?.trim() || null,
    capacity: member.capacity,
    hasPhoto: photos.has(member.id),
    openTasks: tasks.get(member.id)?.length ?? 0,
    activeProjects: projects.get(member.id)?.length ?? 0,
    onVacation: away.has(member.id),
    skills: skillsByStaff.get(member.id) ?? [],
  }));
  const order = [...etapas].sort((a, b) => a.sortOrder - b.sortOrder).map((etapa) => etapa.name.trim());
  return buildPersonasOverview(people, order, filters);
}

/** `qk.personas.perfil(id)`: datos generales, información laboral, vacaciones and próxima ausencia (#1281); null when the person does not exist. */
export async function loadPersonaPerfil(user: AuthenticatedUser, input: { id: string }): Promise<PersonaPerfil | null> {
  const isSelf = user.member.id === input.id;
  if (!isSelf && !resolveTeamCapabilities(user).canViewTeam) throw new Error("FORBIDDEN");
  const manage = canManagePeople(user);
  const [everyone, [profile]] = await Promise.all([
    listStaff({ includeInactive: true }),
    db
      .select({
        address: staffProfiles.address,
        birthDate: staffProfiles.birthDate,
        contractType: staffProfiles.contractType,
        vacationDays: staffProfiles.vacationDays,
        emergencyContactName: staffProfiles.emergencyContactName,
        emergencyContactRelation: staffProfiles.emergencyContactRelation,
        emergencyContactPhone: staffProfiles.emergencyContactPhone,
      })
      .from(staffProfiles)
      .where(eq(staffProfiles.staffId, input.id))
      .limit(1),
  ]);
  const member = everyone.find((row) => row.id === input.id);
  if (!member) return null;
  const leader = member.leaderId ? everyone.find((row) => row.id === member.leaderId) : null;

  const today = vacationsToday();
  const [policy, entries, photoUrl, absences, holidays, settings] = await Promise.all([
    getVacationPolicy(db),
    listLedgerEntries(input.id, db),
    getStaffPhotoUrl(input.id),
    approvedAbsences(db, { from: today, to: `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`, staffIds: [input.id] }),
    listHolidays({ from: today, to: `${Number(today.slice(0, 4)) + 2}-12-31` }, db),
    getTimeTrackingSettings(),
  ]);
  const balances = await loadPersonBalances({
    people: [{ staffId: input.id, startDate: member.hireDate ?? null, overrideDays: profile?.vacationDays ?? null }],
    entries,
    policy,
    today,
  });
  const balance = balances.get(input.id)?.balance ?? { available: 0, taken: 0, pending: 0 };

  return {
    id: member.id,
    name: fullName(member),
    photoUrl,
    puesto: puestoOf(member),
    area: member.candidatePhases?.[0]?.workflowName?.trim() || null,
    email: member.email?.trim() || null,
    phone: member.phone?.trim() || null,
    birthday: birthdayDayMonth(profile?.birthDate),
    private: buildPrivateData(profile ?? null, canSeePersonalData({ canManagePeople: manage, isSelf })),
    laboral: {
      hireDate: member.hireDate ?? null,
      contractType: asContractType(profile?.contractType),
      leader: leader ? { id: leader.id, name: fullName(leader) } : null,
    },
    vacaciones: buildVacaciones({
      today,
      balance,
      next: nextAbsence(absences, today, (range) => countVacationDays({ ...range, duration: "dia", workDays: settings.workDays, hoursPerDay: settings.hoursPerDay, holidays })),
    }),
    can: buildCan({ canManagePeople: manage, isSelf }),
  };
}

function fullName(member: { name: string; lastName?: string | null; email?: string | null }): string {
  return [member.name, member.lastName].map((part) => part?.trim()).filter(Boolean).join(" ") || member.email || "";
}

/**
 * `qk.personas.skills(id)`: the person's habilidades and, for whoever can edit
 * them (the person or `canManagePeople`), the team's suggestions. Visible to
 * `canViewTeam` and to the person, else FORBIDDEN.
 */
export async function loadPersonaSkills(user: AuthenticatedUser, input: { id: string }): Promise<PersonaSkillsData> {
  const isSelf = user.member.id === input.id;
  const canEdit = isSelf || canManagePeople(user);
  if (!isSelf && !resolveTeamCapabilities(user).canViewTeam) throw new Error("FORBIDDEN");
  const skills = await listStaffSkills(input.id);
  if (!canEdit) return { skills, suggestions: [] };
  const team = await listTeamSkillLabels();
  return { skills, suggestions: buildSkillSuggestions(team.map((row) => row.label), skills) };
}

/**
 * `qk.personas.experiencia(id)`: the projects the person was responsable,
 * coordinador or member of, newest first (#1284). The person themself or
 * `canViewTeam` with `canViewProjects`; anyone else FORBIDDEN or empty.
 * One statement; prospects, cancelled and deleted projects are left out.
 */
export async function loadPersonaExperiencia(user: AuthenticatedUser, input: { id: string }): Promise<PersonaExperienciaData> {
  const isSelf = user.member.id === input.id;
  if (!isSelf && !resolveTeamCapabilities(user).canViewTeam) throw new Error("FORBIDDEN");
  if (!isSelf && !resolveProjectsCapabilities(user).canViewProjects) return { items: [], total: 0 };

  const rows = await db
    .select({
      id: projects.id,
      name: projects.name,
      status: projects.status,
      startDate: projects.startDate,
      endDate: projects.endDate,
      createdAt: projects.createdAt,
      managerId: projects.managerId,
      coordinatorId: projects.coordinatorId,
      coverDriveFileId: projects.coverDriveFileId,
      coverUpdatedAt: projects.coverUpdatedAt,
      photosFolderId: projects.photosFolderId,
      total: sql<number>`(count(*) over())::int`,
    })
    .from(projects)
    .where(
      and(
        isNull(projects.deletedAt),
        inArray(projects.status, [...EXPERIENCIA_STATUSES]),
        or(
          eq(projects.managerId, input.id),
          eq(projects.coordinatorId, input.id),
          exists(
            db
              .select({ one: sql`1` })
              .from(projectMembers)
              .where(and(eq(projectMembers.projectId, projects.id), eq(projectMembers.staffId, input.id))),
          ),
        ),
      ),
    )
    .orderBy(sql`coalesce(${projects.startDate}, (${projects.createdAt} at time zone 'UTC')::date) desc`, projects.id)
    .limit(EXPERIENCIA_MAX);
  return buildExperiencia(
    input.id,
    rows.map((r) => ({ ...r, status: r.status as ExperienciaProjectRow["status"] })),
    rows[0]?.total,
  );
}

/**
 * `qk.personas.analisis(id)`: Análisis de Chavita (#1285, D14). Only for
 * `canManagePeople`, the person's leader and the person; null for anyone else
 * and while the nightly job has nothing for the person.
 */
export async function loadPersonaAnalisis(user: AuthenticatedUser, input: { id: string }): Promise<PersonaAnalisis | null> {
  if (!(await canSeeAnalisis(user, input.id))) return null;
  const [row] = await db.select().from(staffAnalysis).where(eq(staffAnalysis.staffId, input.id)).limit(1);
  return row ? analisisFromRow(row) : null;
}

async function canSeeAnalisis(user: AuthenticatedUser, staffId: string): Promise<boolean> {
  if (user.member.id === staffId || canManagePeople(user)) return true;
  const [person] = await db.select({ leaderId: staff.leaderId }).from(staff).where(eq(staff.id, staffId)).limit(1);
  return person?.leaderId === user.member.id;
}

/** `qk.personas.bienestar(id)`: the person's prestaciones and the catalog (#1286). */
export async function loadPersonaBienestar(user: AuthenticatedUser, input: { id: string }): Promise<PersonaBienestarData> {
  void user;
  if (!(await staffExists(input.id))) return { assigned: [], catalog: [] };
  const [assigned, catalog] = await Promise.all([listStaffBenefits(input.id), listBenefits({ activeOnly: true })]);
  return { assigned, catalog };
}

/** `qk.personas.beneficios()`: the catalog of Ajustes › Prestaciones (#1286). */
export async function loadBeneficiosCatalog(user: AuthenticatedUser): Promise<BeneficiosCatalogData> {
  if (!canManagePeople(user)) throw new Error("FORBIDDEN");
  return { benefits: await listBenefits() };
}

/** `qk.personas.reviews(id)`: the person's evaluaciones, newest first; empty without access (#1287). */
export async function loadPersonaReviews(user: AuthenticatedUser, input: { id: string }): Promise<PersonaReviewsData> {
  const viewerId = user.member.id;
  const isLeader = await performanceReviewsRepository.isLeaderOf(viewerId, input.id);
  const access = resolveReviewAccess({ canManagePeople: canManagePeople(user), isLeader, isSelf: viewerId === input.id });
  if (!access.canRead) return { reviews: [], canWrite: false };
  return { reviews: await performanceReviewsRepository.listReviews(input.id), canWrite: access.canWrite };
}
