// @vitest-environment node
import { describe, expect, it } from "vitest";

import { canDecideUnderApprover, filterDeciders } from "@/lib/vacations/approvers";

describe("canDecideUnderApprover", () => {
  it("permiso: Administrador and Dirección decide, others do not", () => {
    expect(canDecideUnderApprover("permiso", "Administrador")).toBe(true);
    expect(canDecideUnderApprover("permiso", "Dirección")).toBe(true);
    expect(canDecideUnderApprover("permiso", "Colaborador" as never)).toBe(false);
    expect(canDecideUnderApprover("permiso", null)).toBe(false);
  });

  it("direccion: only Dirección decides", () => {
    expect(canDecideUnderApprover("direccion", "Dirección")).toBe(true);
    expect(canDecideUnderApprover("direccion", "Administrador")).toBe(false);
    expect(canDecideUnderApprover("direccion", undefined)).toBe(false);
  });

  it("lider_directo routes like permiso while there is no leader relation", () => {
    expect(canDecideUnderApprover("lider_directo", "Administrador")).toBe(true);
    expect(canDecideUnderApprover("lider_directo", "Colaborador" as never)).toBe(false);
  });
});

describe("filterDeciders", () => {
  const people = [
    { id: "a", access: "Administrador" as const },
    { id: "d", access: "Dirección" as const },
  ];
  it("keeps only Dirección for direccion", () => {
    expect(filterDeciders("direccion", people).map((p) => p.id)).toEqual(["d"]);
  });
  it("keeps every decider for permiso", () => {
    expect(filterDeciders("permiso", people).map((p) => p.id)).toEqual(["a", "d"]);
  });
});
