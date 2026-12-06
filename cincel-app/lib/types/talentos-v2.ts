/**
 * Talentos v2 contracts (#1278, plan `docs/phases/clientes-talentos-v2-milestones.md`):
 * the shared names of the Personas overview and the worker profile. Plain
 * types and constants, client-safe; Phases 1 and 2 are coded against these
 * while the stubs return empty defaults.
 */
import type { ProjectKind } from "@/lib/types/proyectos-v2";

// ── Personas overview (D10, D11, D12) ───────────────────────────────────────

export type PersonasEstado = "todos" | "activos" | "vacaciones";

export const PERSONAS_ESTADO_LABEL: Record<PersonasEstado, string> = {
  todos: "Todos",
  activos: "Activos",
  vacaciones: "En vacaciones",
};

/** The only view switch of the overview (D10); it is UI state, not part of the query key. */
export type PersonasLayout = "tarjetas" | "lista";

export type PersonasOverviewFilters = {
  /** Matches name, puesto and skills (D17). */
  q: string;
  /** An área name; null = every área. */
  area: string | null;
  estado: PersonasEstado;
};

export type PersonasAreaCount = { area: string; count: number };

/** One person card or list row. */
export type PersonaCardData = {
  id: string;
  name: string;
  photoUrl: string | null;
  puesto: string | null;
  area: string | null;
  /** On approved vacation today. */
  onVacation: boolean;
  /** N proyectos: the active projects the person is on (D12). */
  activeProjects: number;
  /** Carga against `staff.capacity`; null hides it (no capacity, ADR 0006). */
  loadPct: number | null;
  email: string | null;
};

export type PersonasOverview = {
  total: number;
  /** One per área, in the area order. */
  areas: PersonasAreaCount[];
  activos: number;
  enVacaciones: number;
  cards: PersonaCardData[];
};

// ── Perfil (D13, D18) ───────────────────────────────────────────────────────

export type ContractType = "tiempo_completo" | "medio_tiempo" | "por_proyecto" | "practicas";

export const CONTRACT_TYPES: readonly ContractType[] = ["tiempo_completo", "medio_tiempo", "por_proyecto", "practicas"];

export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  tiempo_completo: "Tiempo completo",
  medio_tiempo: "Medio tiempo",
  por_proyecto: "Por proyecto",
  practicas: "Prácticas",
};

/** Address and emergency contact: only for `canManagePeople` and the person (D13); null for anyone else. */
export type PersonaPrivateData = {
  address: string | null;
  emergencyContact: { name: string | null; relation: string | null; phone: string | null } | null;
};

export type PersonaVacaciones = {
  /** Label of the current period, e.g. "2026". */
  periodLabel: string;
  totalDays: number;
  usedDays: number;
  availableDays: number;
  /** The next approved absence from today. */
  next: { startOn: string; endOn: string; days: number } | null;
};

export type PersonaPerfil = {
  id: string;
  name: string;
  photoUrl: string | null;
  puesto: string | null;
  area: string | null;
  /** Work email, phone and birthday (day and month) are visible to all staff (D13). */
  email: string | null;
  phone: string | null;
  /** `MM-DD`; the year is never sent. */
  birthday: string | null;
  /** Null unless the viewer is `canManagePeople` or the person. */
  private: PersonaPrivateData | null;
  laboral: {
    /** ISO date of `hire_date`. */
    hireDate: string | null;
    contractType: ContractType | null;
    leader: { id: string; name: string } | null;
  };
  vacaciones: PersonaVacaciones;
  /** What the viewer may do on this profile. */
  can: { edit: boolean; changePhoto: boolean; manageSkills: boolean; manageReviews: boolean; manageBenefits: boolean };
};

// ── Habilidades (D17) ───────────────────────────────────────────────────────

export const SKILL_LABEL_MAX = 60;

export type PersonaSkill = { id: string; label: string; sortOrder: number };

export type PersonaSkillsData = {
  skills: PersonaSkill[];
  /** Labels already used in the team and not yet on this person. */
  suggestions: string[];
};

// ── Experiencia en proyectos ────────────────────────────────────────────────

export type PersonaProjectRole = "responsable" | "coordinador" | "miembro";

export const PERSONA_PROJECT_ROLE_LABEL: Record<PersonaProjectRole, string> = {
  responsable: "Responsable",
  coordinador: "Coordinador",
  miembro: "Miembro del equipo",
};

export type PersonaExperienciaItem = {
  projectId: string;
  name: string;
  coverUrl: string | null;
  role: PersonaProjectRole;
  startDate: string | null;
  endDate: string | null;
  status: "activo" | "pausado" | "completado" | "cancelado";
};

export type PersonaExperienciaData = { items: PersonaExperienciaItem[]; total: number };

// ── Análisis de Chavita (D14) ───────────────────────────────────────────────

/** Nightly metrics; every row is null (and hidden) when there is no data behind it. */
export type PersonaAnalisis = {
  /** Chavita's one-line summary. */
  summary: string | null;
  destacaEn: ProjectKind | null;
  /** Average delivery time against plan, in days; negative = ahead of plan. */
  entregaVsPlanDays: number | null;
  /** Client rating (1 to 5) once captured at project closing. */
  calificacionClientes: { average: number; count: number } | null;
  mejoresComentarios: string[];
  /** ISO timestamp of the last nightly run. */
  computedAt: string | null;
};

// ── Bienestar Cincel (D15) ──────────────────────────────────────────────────

export type Benefit = {
  id: string;
  name: string;
  /** Name of a lucide icon; null = the default one. */
  icon: string | null;
  description: string | null;
  active: boolean;
  sortOrder: number;
};

export type PersonaBienestarData = {
  assigned: Benefit[];
  /** Active catalog entries, for the editor of `canManagePeople`. */
  catalog: Benefit[];
};

/** `qk.personas.beneficios()`: the catalog of Ajustes › Prestaciones. */
export type BeneficiosCatalogData = { benefits: Benefit[] };

// ── Evaluaciones (D16) ──────────────────────────────────────────────────────

export const REVIEW_SCORE_MIN = 1;
export const REVIEW_SCORE_MAX = 5;

export type PerformanceReview = {
  id: string;
  staffId: string;
  periodLabel: string;
  /** ISO date. */
  reviewedOn: string;
  /** 1.0 to 5.0. */
  score: number;
  feedback: string | null;
  reviewerId: string | null;
  reviewerName: string | null;
};

export type PersonaReviewsData = {
  /** Newest first; empty for a viewer without access. */
  reviews: PerformanceReview[];
  /** Whether the viewer can create and edit reviews (`canManagePeople` or the person's leader). */
  canWrite: boolean;
};

// ── Writes ──────────────────────────────────────────────────────────────────

export type PerformanceReviewDraft = {
  staffId: string;
  periodLabel: string;
  reviewedOn: string;
  score: number;
  feedback: string | null;
};

export type BenefitDraft = {
  name: string;
  icon: string | null;
  description: string | null;
};
