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

  it("lider_directo keeps the coarse gate without a request scope", () => {
    expect(canDecideUnderApprover("lider_directo", "Administrador")).toBe(true);
    expect(canDecideUnderApprover("lider_directo", "Colaborador" as never)).toBe(false);
  });

  const scope = (actorId: string, route: { requesterLeaderId: string | null; leaderCanDecide: boolean; stage?: "first" | "second" }) => ({ actorId, route });

  it("lider_directo: only the leader decides when the leader can decide", () => {
    const route = { requesterLeaderId: "l", leaderCanDecide: true };
    expect(canDecideUnderApprover("lider_directo", "Administrador", scope("l", route))).toBe(true);
    expect(canDecideUnderApprover("lider_directo", "Administrador", scope("x", route))).toBe(false);
    expect(canDecideUnderApprover("lider_directo", "Dirección", scope("d", route))).toBe(false);
  });

  it("lider_directo: no leader (or one who cannot decide) falls back to Dirección", () => {
    for (const route of [
      { requesterLeaderId: null, leaderCanDecide: false },
      { requesterLeaderId: "l", leaderCanDecide: false },
    ]) {
      expect(canDecideUnderApprover("lider_directo", "Dirección", scope("d", route))).toBe(true);
      expect(canDecideUnderApprover("lider_directo", "Administrador", scope("a", route))).toBe(false);
    }
  });

  it("lider_directo: the second level goes to Dirección even with a leader", () => {
    const route = { requesterLeaderId: "l", leaderCanDecide: true, stage: "second" as const };
    expect(canDecideUnderApprover("lider_directo", "Administrador", scope("l", route))).toBe(false);
    expect(canDecideUnderApprover("lider_directo", "Dirección", scope("d", route))).toBe(true);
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
  it("lider_directo routes notifications to the leader, else to Dirección", () => {
    expect(filterDeciders("lider_directo", people, { requesterLeaderId: "a" }).map((p) => p.id)).toEqual(["a"]);
    expect(filterDeciders("lider_directo", people, { requesterLeaderId: null }).map((p) => p.id)).toEqual(["d"]);
    expect(filterDeciders("lider_directo", people, { requesterLeaderId: "zz" }).map((p) => p.id)).toEqual(["d"]);
    expect(filterDeciders("lider_directo", people, { requesterLeaderId: "a", stage: "second" }).map((p) => p.id)).toEqual(["d"]);
  });
  it("keeps every decider for permiso", () => {
    expect(filterDeciders("permiso", people).map((p) => p.id)).toEqual(["a", "d"]);
  });
});
