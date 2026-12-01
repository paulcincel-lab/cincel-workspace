import { describe, expect, it } from "vitest";

import { ProjectInfoPatchSchema, UpdateProjectInfoInputSchema } from "@/lib/validation/proyectos-v2";

const id = "00000000-0000-4000-8000-000000000001";

describe("ProjectInfoPatchSchema", () => {
  it("accepts a partial patch and an empty one", () => {
    expect(ProjectInfoPatchSchema.safeParse({}).success).toBe(true);
    expect(ProjectInfoPatchSchema.safeParse({ projectKind: "oficinas", surfaceM2: 120.5, scope: "decoracion" }).success).toBe(true);
  });

  it("accepts null to clear a field", () => {
    const parsed = ProjectInfoPatchSchema.safeParse({ surfaceM2: null, scope: null, projectKind: null, endDate: null });
    expect(parsed.success).toBe(true);
  });

  it("turns blank text into none and trims", () => {
    const parsed = ProjectInfoPatchSchema.parse({ addressStreet: "   ", addressCity: " Mérida " });
    expect(parsed.addressStreet).toBeNull();
    expect(parsed.addressCity).toBe("Mérida");
  });

  it("rejects an unknown kind or scope, a non-positive surface and a long description", () => {
    expect(ProjectInfoPatchSchema.safeParse({ projectKind: "bodega" }).success).toBe(false);
    expect(ProjectInfoPatchSchema.safeParse({ scope: "todo" }).success).toBe(false);
    expect(ProjectInfoPatchSchema.safeParse({ surfaceM2: 0 }).success).toBe(false);
    expect(ProjectInfoPatchSchema.safeParse({ surfaceM2: -3 }).success).toBe(false);
    expect(ProjectInfoPatchSchema.safeParse({ description: "x".repeat(501) }).success).toBe(false);
    expect(ProjectInfoPatchSchema.safeParse({ description: "x".repeat(500) }).success).toBe(true);
  });

  it("rejects malformed dates and an end date before the start date", () => {
    expect(ProjectInfoPatchSchema.safeParse({ startDate: "01/02/2026" }).success).toBe(false);
    const result = ProjectInfoPatchSchema.safeParse({ startDate: "2026-05-10", endDate: "2026-05-01" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(["endDate"]);
    expect(ProjectInfoPatchSchema.safeParse({ startDate: "2026-05-10", endDate: "2026-05-10" }).success).toBe(true);
  });

  it("rejects a responsable that is not an id", () => {
    expect(ProjectInfoPatchSchema.safeParse({ managerId: "ana" }).success).toBe(false);
    expect(ProjectInfoPatchSchema.safeParse({ coordinatorId: id }).success).toBe(true);
  });

  it("the action input needs a project id", () => {
    expect(UpdateProjectInfoInputSchema.safeParse({ id: "nope", patch: {} }).success).toBe(false);
    expect(UpdateProjectInfoInputSchema.safeParse({ id, patch: { description: "Casa" } }).success).toBe(true);
  });
});
