/**
 * The draft of "¿Dónde trabajas hoy?" (#1193): what the picker holds before
 * it becomes a `WorkLocationChoice`. Pure and client-safe.
 */
import { normalizeChoice } from "@/lib/time-tracking/work-location";
import type { WorkLocationChoice, WorkLocationKind, WorkLocationPickerData, WorkSite } from "@/lib/types/work-location";

export type LocationDraft = {
  kind: WorkLocationKind | null;
  siteId: string | null;
  projectId: string | null;
  otherLabel: string;
};

export const EMPTY_DRAFT: LocationDraft = { kind: null, siteId: null, projectId: null, otherLabel: "" };

/** The offices a person can pick in Oficina. */
export function officeSites(data: Pick<WorkLocationPickerData, "sites">): WorkSite[] {
  return data.sites.filter((site) => site.kind === "oficina");
}

function fromChoice(choice: WorkLocationChoice): LocationDraft {
  return {
    kind: choice.kind,
    siteId: choice.siteId ?? null,
    projectId: choice.projectId ?? null,
    otherLabel: choice.otherLabel ?? "",
  };
}

/** Whether the choice still points at places that exist (a remembered answer may be stale). */
function stillValid(choice: WorkLocationChoice, data: WorkLocationPickerData): boolean {
  if (choice.kind === "oficina") return !choice.siteId || officeSites(data).some((site) => site.id === choice.siteId);
  if (choice.kind === "obra") return !choice.projectId || data.projects.some((project) => project.id === choice.projectId);
  return true;
}

/** The pre-selected answer: the remembered one, then the person's default, then nothing (one office is pre-picked). */
export function initialDraft(data: WorkLocationPickerData, remembered: WorkLocationChoice | null): LocationDraft {
  const base = [remembered, data.defaultChoice].find((choice) => choice && stillValid(choice, data));
  const draft = base ? fromChoice(base) : EMPTY_DRAFT;
  return withSingleOffice(draft, data);
}

/** Picking Oficina with one office only pre-selects it. */
export function withSingleOffice(draft: LocationDraft, data: Pick<WorkLocationPickerData, "sites">): LocationDraft {
  if (draft.kind !== "oficina" || draft.siteId) return draft;
  const offices = officeSites(data);
  return offices.length === 1 ? { ...draft, siteId: offices[0].id } : draft;
}

/** The draft as an answer, or null while something it asks for is missing. */
export function draftToChoice(draft: LocationDraft, data: WorkLocationPickerData): WorkLocationChoice | null {
  if (!draft.kind) return null;
  if (draft.kind === "oficina" && !draft.siteId && officeSites(data).length > 0) return null;
  if (draft.kind === "obra" && !draft.projectId && data.projects.length > 0) return null;
  const choice = normalizeChoice({
    kind: draft.kind,
    siteId: draft.kind === "oficina" ? draft.siteId : null,
    projectId: draft.kind === "obra" ? draft.projectId : null,
    otherLabel: draft.kind === "otro" ? draft.otherLabel : null,
  });
  if (!choice) return null;
  return { kind: choice.kind, siteId: choice.siteId, projectId: choice.projectId, otherLabel: choice.otherLabel };
}

/** The site whose radius the browser check uses: the chosen office, or the obra site of the chosen project. */
export function siteToVerify(choice: WorkLocationChoice, data: Pick<WorkLocationPickerData, "sites">): WorkSite | null {
  if (choice.kind === "oficina") return data.sites.find((site) => site.id === choice.siteId) ?? null;
  if (choice.kind === "obra") return data.sites.find((site) => site.kind === "obra" && site.projectId === choice.projectId) ?? null;
  return null;
}

/**
 * Whether starting the jornada must show the picker, given the policy and the
 * person's default. While the default is still loading, "solo si cambia" asks.
 */
export function startNeedsPicker(ask: "siempre" | "solo_si_cambia" | "nunca" | undefined, data: WorkLocationPickerData | undefined): boolean {
  if (ask === "siempre") return true;
  if (ask === "solo_si_cambia") return !data || data.defaultChoice === null;
  return false;
}
