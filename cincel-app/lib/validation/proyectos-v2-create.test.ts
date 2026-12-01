import { describe, expect, it } from "vitest";

import { EMPTY_NEW_PROJECT_DRAFT } from "@/lib/types/proyectos-v2";
import { NewProjectDraftSchema } from "@/lib/validation/proyectos-v2";

const id = "11111111-1111-4111-8111-111111111111";
const ok = { ...EMPTY_NEW_PROJECT_DRAFT, name: "Casa Roble" };

describe("NewProjectDraftSchema", () => {
  it("accepts the minimum draft: only the name", () => {
    expect(NewProjectDraftSchema.safeParse(ok).success).toBe(true);
  });

  it("accepts a full draft", () => {
    const full = {
      ...ok,
      clientId: id,
      projectKind: "residencial",
      projectType: "Casa",
      surfaceM2: 120.5,
      scope: "diseno_construccion",
      description: "x".repeat(500),
      addressStreet: "Calle 1",
      addressCity: "CDMX",
      addressState: "CDMX",
      startDate: "2026-12-01",
      endDate: "2027-03-01",
      flowId: id,
      initialWorkflowId: id,
      initialPhaseIds: [id],
      managerId: id,
      coordinatorId: id,
      supportIds: [id],
      originStaffId: id,
      prospectId: id,
    };
    expect(NewProjectDraftSchema.safeParse(full).success).toBe(true);
  });

  it("accepts a new client by name", () => {
    expect(NewProjectDraftSchema.safeParse({ ...ok, newClientName: "Familia Pérez" }).success).toBe(true);
  });

  it.each([
    ["an empty name", { name: "   " }],
    ["a name over 120 characters", { name: "x".repeat(121) }],
    ["a client that is not a uuid", { clientId: "nope" }],
    ["an unknown kind", { projectKind: "industrial" }],
    ["an unknown scope", { scope: "todo" }],
    ["a surface of zero", { surfaceM2: 0 }],
    ["a description over 500 characters", { description: "x".repeat(501) }],
    ["a malformed start date", { startDate: "01/12/2026" }],
    ["a malformed end date", { endDate: "2026-13" }],
    ["a flow that is not a uuid", { flowId: "x" }],
    ["fases that are not uuids", { initialPhaseIds: ["x"] }],
    ["a manager that is not a uuid", { managerId: "x" }],
    ["support that is not uuids", { supportIds: ["x"] }],
    ["an empty new client name", { newClientName: " " }],
    ["a prospect that is not a uuid", { prospectId: "x" }],
  ])("rejects %s", (_label, patch) => {
    expect(NewProjectDraftSchema.safeParse({ ...ok, ...patch }).success).toBe(false);
  });
});
