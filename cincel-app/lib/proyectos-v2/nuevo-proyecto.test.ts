import { describe, expect, it } from "vitest";

import type { ProjectCreateStartOptions } from "@/lib/types/core";
import { EMPTY_NEW_PROJECT_DRAFT, type NewProjectDraft } from "@/lib/types/proyectos-v2";

import {
  buildCreateInput,
  firstInvalidStep,
  isCreateInputValid,
  parseSurface,
  startForEtapa,
  startForFlow,
  validateStep,
} from "./nuevo-proyecto";

const W1 = "11111111-1111-4111-8111-111111111111";
const W2 = "22222222-2222-4222-8222-222222222222";
const P1 = "33333333-3333-4333-8333-333333333333";
const P2 = "44444444-4444-4444-8444-444444444444";
const F1 = "55555555-5555-4555-8555-555555555555";
const F2 = "66666666-6666-4666-8666-666666666666";
const S1 = "77777777-7777-4777-8777-777777777777";
const S2 = "88888888-8888-4888-8888-888888888888";
const C1 = "99999999-9999-4999-8999-999999999999";

const OPTIONS: ProjectCreateStartOptions = {
  defaultWorkflowId: W1,
  etapas: [
    { id: W1, key: "presale", name: "Presale", sortOrder: 1, phases: [{ id: P1, name: "Visita", sortOrder: 1, templateCount: 3 }] },
    { id: W2, key: "diseno", name: "Diseño", sortOrder: 2, phases: [{ id: P2, name: "Anteproyecto", sortOrder: 1, templateCount: 2 }] },
  ],
  flows: [
    { id: F1, name: "Estándar", isDefault: true, defaultWorkflowId: W1, workflowIds: [W1, W2] },
    { id: F2, name: "Diseño", isDefault: false, defaultWorkflowId: W2, workflowIds: [W2] },
  ],
};

const FILLED: NewProjectDraft = {
  ...EMPTY_NEW_PROJECT_DRAFT,
  name: "  Casa Lomas  ",
  clientId: C1,
  projectKind: "residencial",
  addressCity: "Monterrey",
  scope: "diseno",
  originStaffId: S1,
  ...startForFlow(OPTIONS, null),
};

describe("parseSurface", () => {
  it("reads decimals with a point or a comma and rejects text", () => {
    expect(parseSurface("")).toBeNull();
    expect(parseSurface("120")).toBe(120);
    expect(parseSurface("120,5")).toBe(120.5);
    expect(parseSurface("abc")).toBeNaN();
  });
});

describe("startForFlow and startForEtapa", () => {
  it("starts the default flow in its first etapa with every fase checked", () => {
    expect(startForFlow(OPTIONS, null)).toEqual({ flowId: F1, initialWorkflowId: W1, initialPhaseIds: [P1] });
    expect(startForFlow(OPTIONS, F2)).toEqual({ flowId: F2, initialWorkflowId: W2, initialPhaseIds: [P2] });
  });
  it("preselects the flow's first etapa even when its auto-start is off", () => {
    const manual: ProjectCreateStartOptions = {
      ...OPTIONS,
      defaultWorkflowId: null,
      flows: [{ id: F2, name: "Diseño", isDefault: true, defaultWorkflowId: null, workflowIds: [W2] }],
    };
    expect(startForFlow(manual, F2)).toEqual({ flowId: F2, initialWorkflowId: W2, initialPhaseIds: [P2] });
  });
  it("Ninguna clears the etapa and its fases", () => {
    expect(startForEtapa(OPTIONS, null)).toEqual({ initialWorkflowId: null, initialPhaseIds: [] });
    expect(startForEtapa(OPTIONS, W2)).toEqual({ initialWorkflowId: W2, initialPhaseIds: [P2] });
  });
});

describe("validateStep", () => {
  const extras = { originRequired: true };
  it("step 1 asks for the required fields", () => {
    const errors = validateStep("info", EMPTY_NEW_PROJECT_DRAFT, extras);
    expect(Object.keys(errors).sort()).toEqual(["clientId", "location", "name", "originStaffId", "projectKind", "scope"]);
  });
  it("accepts a filled step 1 and skips the origin for non-admins", () => {
    expect(validateStep("info", FILLED, extras)).toEqual({});
    const { originStaffId: _o, ...rest } = FILLED;
    void _o;
    expect(validateStep("info", rest as NewProjectDraft, { originRequired: false })).toEqual({});
  });
  it("accepts a new client name instead of a client id", () => {
    const draft = { ...FILLED, clientId: null, newClientName: "Familia Gómez" };
    expect(validateStep("info", draft, extras)).toEqual({});
  });
  it("asks for the type text on Otro and checks the dates and description length", () => {
    const errors = validateStep(
      "info",
      { ...FILLED, projectKind: "otro", startDate: "2026-12-10", endDate: "2026-12-01", description: "x".repeat(501) },
      extras,
    );
    expect(Object.keys(errors).sort()).toEqual(["description", "endDate", "projectType"]);
  });
  it("step 2 needs a fase when the etapa has fases", () => {
    expect(validateStep("alcance", { ...FILLED, initialPhaseIds: [] }, extras, OPTIONS).phases).toBeTruthy();
    expect(validateStep("alcance", FILLED, extras, OPTIONS)).toEqual({});
    expect(validateStep("alcance", { ...FILLED, initialWorkflowId: null, initialPhaseIds: [] }, extras, OPTIONS)).toEqual({});
  });
  it("step 3 rejects the same person as responsable and coordinador", () => {
    expect(validateStep("equipo", { ...FILLED, managerId: S1, coordinatorId: S1 }, extras).coordinatorId).toBeTruthy();
    expect(validateStep("equipo", { ...FILLED, managerId: S1, coordinatorId: S2 }, extras)).toEqual({});
  });
});

describe("firstInvalidStep", () => {
  it("returns the first step with errors, or null", () => {
    const extras = { originRequired: true };
    expect(firstInvalidStep(EMPTY_NEW_PROJECT_DRAFT, extras, OPTIONS)?.step).toBe("info");
    expect(firstInvalidStep({ ...FILLED, initialPhaseIds: [] }, extras, OPTIONS)?.step).toBe("alcance");
    expect(firstInvalidStep(FILLED, extras, OPTIONS)).toBeNull();
  });
});

describe("buildCreateInput", () => {
  it("trims, fills the type text from the kind and drops the leaders from the support list", () => {
    const input = buildCreateInput({ ...FILLED, managerId: S1, coordinatorId: S2, supportIds: [S1, S2, C1] });
    expect(input.name).toBe("Casa Lomas");
    expect(input.projectType).toBe("Residencial");
    expect(input.supportIds).toEqual([C1]);
    expect(isCreateInputValid(input)).toBe(true);
  });
  it("keeps the typed type on Otro and the new client only without a client id", () => {
    expect(buildCreateInput({ ...FILLED, projectKind: "otro", projectType: " Hotel " }).projectType).toBe("Hotel");
    expect(buildCreateInput({ ...FILLED, newClientName: "Nuevo" }).newClientName).toBeNull();
    expect(buildCreateInput({ ...FILLED, clientId: null, newClientName: " Nuevo " }).newClientName).toBe("Nuevo");
  });
});
