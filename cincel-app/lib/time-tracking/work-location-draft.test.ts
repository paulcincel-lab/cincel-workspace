// @vitest-environment node
/** The draft of "¿Dónde trabajas hoy?" (#1193): pre-selection, completeness and who asks. */
import { describe, expect, it } from "vitest";

import {
  draftToChoice,
  EMPTY_DRAFT,
  initialDraft,
  siteToVerify,
  startNeedsPicker,
} from "@/lib/time-tracking/work-location-draft";
import type { WorkLocationPickerData, WorkSite } from "@/lib/types/work-location";

const office = (id: string, name: string): WorkSite => ({
  id,
  name,
  address: null,
  kind: "oficina",
  projectId: null,
  radiusM: 150,
  lat: 19.4,
  lng: -99.1,
  active: true,
});

const data = (patch: Partial<WorkLocationPickerData> = {}): WorkLocationPickerData => ({
  ask: "siempre",
  allowChange: true,
  verifyEnabled: false,
  verifyRequired: false,
  sites: [office("s1", "Sede Centro"), office("s2", "Sede Norte")],
  projects: [{ id: "p1", name: "Casa Lomas" }],
  defaultChoice: null,
  ...patch,
});

describe("initialDraft", () => {
  it("starts empty with no remembered answer or default", () => {
    expect(initialDraft(data(), null)).toEqual(EMPTY_DRAFT);
  });

  it("pre-selects the remembered answer the next day, before the default", () => {
    const withDefault = data({ defaultChoice: { kind: "home_office" } });
    expect(initialDraft(withDefault, { kind: "obra", projectId: "p1" })).toMatchObject({ kind: "obra", projectId: "p1" });
    expect(initialDraft(withDefault, null)).toMatchObject({ kind: "home_office" });
  });

  it("ignores a remembered place that no longer exists", () => {
    expect(initialDraft(data(), { kind: "obra", projectId: "gone" })).toEqual(EMPTY_DRAFT);
    expect(initialDraft(data(), { kind: "oficina", siteId: "gone" })).toEqual(EMPTY_DRAFT);
  });

  it("pre-selects the only office", () => {
    expect(initialDraft(data({ sites: [office("s1", "Sede Centro")] }), { kind: "oficina" })).toMatchObject({ siteId: "s1" });
  });
});

describe("draftToChoice", () => {
  it("needs a kind and what the kind asks for", () => {
    expect(draftToChoice(EMPTY_DRAFT, data())).toBeNull();
    expect(draftToChoice({ ...EMPTY_DRAFT, kind: "oficina" }, data())).toBeNull();
    expect(draftToChoice({ ...EMPTY_DRAFT, kind: "obra" }, data())).toBeNull();
    expect(draftToChoice({ ...EMPTY_DRAFT, kind: "otro", otherLabel: " " }, data())).toBeNull();
  });

  it("does not ask for a site or project that does not exist", () => {
    expect(draftToChoice({ ...EMPTY_DRAFT, kind: "oficina" }, data({ sites: [] }))).toMatchObject({ kind: "oficina", siteId: null });
    expect(draftToChoice({ ...EMPTY_DRAFT, kind: "obra" }, data({ projects: [] }))).toMatchObject({ kind: "obra", projectId: null });
  });

  it("keeps only the field of the chosen kind", () => {
    expect(
      draftToChoice({ kind: "home_office", siteId: "s1", projectId: "p1", otherLabel: "x" }, data()),
    ).toEqual({ kind: "home_office", siteId: null, projectId: null, otherLabel: null });
    expect(draftToChoice({ ...EMPTY_DRAFT, kind: "otro", otherLabel: "Visita a proveedor" }, data())).toMatchObject({
      kind: "otro",
      otherLabel: "Visita a proveedor",
    });
  });
});

describe("startNeedsPicker", () => {
  it("asks always, never, or only without a default", () => {
    expect(startNeedsPicker("siempre", data({ defaultChoice: { kind: "home_office" } }))).toBe(true);
    expect(startNeedsPicker("nunca", data())).toBe(false);
    expect(startNeedsPicker(undefined, data())).toBe(false);
    expect(startNeedsPicker("solo_si_cambia", data({ defaultChoice: { kind: "home_office" } }))).toBe(false);
    expect(startNeedsPicker("solo_si_cambia", data())).toBe(true);
    expect(startNeedsPicker("solo_si_cambia", undefined)).toBe(true);
  });
});

describe("siteToVerify", () => {
  it("checks the chosen office and the obra site of the chosen project", () => {
    const obra: WorkSite = { ...office("o1", "Casa Lomas"), kind: "obra", projectId: "p1" };
    const places = data({ sites: [office("s1", "Sede Centro"), obra] });
    expect(siteToVerify({ kind: "oficina", siteId: "s1" }, places)?.id).toBe("s1");
    expect(siteToVerify({ kind: "obra", projectId: "p1" }, places)?.id).toBe("o1");
    expect(siteToVerify({ kind: "home_office" }, places)).toBeNull();
  });
});
