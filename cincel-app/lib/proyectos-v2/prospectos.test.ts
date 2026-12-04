// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  addProspect,
  computeKpis,
  filterProspects,
  formatProspectValue,
  formatShortDate,
  parseValueInput,
  patchProspect,
  removeProspect,
  replaceProspect,
  restoreProspect,
  tempProspectRow,
} from "@/lib/proyectos-v2/prospectos";
import type { ProspectRow, ProspectosPageData } from "@/lib/types/proyectos-v2";

const TODAY = "2026-12-01";

function row(id: string, over: Partial<ProspectRow> = {}): ProspectRow {
  return {
    id,
    name: `Prospecto ${id}`,
    stage: "en_revision",
    estimatedValueMxn: 1000,
    nextStepOn: null,
    nextStepNote: null,
    projectKind: null,
    scope: null,
    clientId: null,
    clientName: null,
    coverUrl: null,
    managerId: null,
    managerName: null,
    lastActivityAt: null,
    lastActivityText: null,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    ...over,
  };
}

function data(rows: ProspectRow[]): ProspectosPageData {
  return { rows, kpis: computeKpis(rows, TODAY, [0, 0, 0, 0]) };
}

describe("prospect cache patches", () => {
  it("add puts the row first and moves the counts and the potential value", () => {
    const next = addProspect(data([row("a")]), row("b", { estimatedValueMxn: 500 }), TODAY);
    expect(next.rows.map((r) => r.id)).toEqual(["b", "a"]);
    expect(next.kpis.count).toBe(2);
    expect(next.kpis.potentialValueMxn).toBe(1500);
    expect(next.kpis.byStage.en_revision).toBe(2);
    expect(next.kpis.weeklyValueMxn).toEqual([0, 0, 0, 1500]);
  });

  it("patching the stage moves the row between the stage counts", () => {
    const next = patchProspect(data([row("a")]), "a", { stage: "seguimiento" }, TODAY);
    expect(next.kpis.byStage).toEqual({ en_revision: 0, propuesta_enviada: 0, seguimiento: 1 });
  });

  it("counts follow-ups due today or earlier", () => {
    const next = patchProspect(data([row("a"), row("b")]), "a", { nextStepOn: "2026-11-30" }, TODAY);
    expect(next.kpis.followUpsDue).toBe(1);
  });

  it("delete then undo puts the row back in place with the same totals", () => {
    const start = data([row("a"), row("b", { estimatedValueMxn: 250 }), row("c")]);
    const removed = removeProspect(start, "b", TODAY);
    expect(removed.rows.map((r) => r.id)).toEqual(["a", "c"]);
    expect(removed.kpis.potentialValueMxn).toBe(2000);
    const back = restoreProspect(removed, start.rows[1]!, 1, TODAY);
    expect(back.rows.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(back.kpis).toEqual(start.kpis);
  });

  it("restore twice does not duplicate the row", () => {
    const start = data([row("a")]);
    expect(restoreProspect(start, row("a"), 0, TODAY).rows).toHaveLength(1);
  });

  it("the temp row is replaced by the real one in place", () => {
    const temp = tempProspectRow({
      tempId: "tmp-1",
      name: "Casa",
      clientId: null,
      clientName: null,
      estimatedValueMxn: null,
      managerId: null,
      managerName: null,
      now: "2026-12-01T10:00:00Z",
    });
    const start = addProspect(data([row("a")]), temp, TODAY);
    const next = replaceProspect(start, "tmp-1", row("real-1", { name: "Casa" }), TODAY);
    expect(next.rows.map((r) => r.id)).toEqual(["real-1", "a"]);
  });

  it("changes to an unknown id leave the data as is", () => {
    const start = data([row("a")]);
    expect(patchProspect(start, "zzz", { stage: "seguimiento" }, TODAY)).toBe(start);
    expect(removeProspect(start, "zzz", TODAY)).toBe(start);
  });
});

describe("filters and copy", () => {
  const rows = [
    row("a", { name: "Casa Lomas", clientName: "Ana Ruiz" }),
    row("b", { name: "Oficinas Centro", stage: "seguimiento", managerName: "Luis Paz" }),
  ];

  it("filters by stage and by name, client or responsable", () => {
    expect(filterProspects(rows, "seguimiento", "").map((r) => r.id)).toEqual(["b"]);
    expect(filterProspects(rows, null, "ruiz").map((r) => r.id)).toEqual(["a"]);
    expect(filterProspects(rows, null, "PAZ").map((r) => r.id)).toEqual(["b"]);
  });

  it("parses the value field", () => {
    expect(parseValueInput("")).toBeNull();
    expect(parseValueInput("$ 1,200,000")).toBe(1200000);
    expect(parseValueInput("350.50")).toBe(350.5);
    expect(parseValueInput("mucho")).toBeUndefined();
    expect(parseValueInput("-5")).toBeUndefined();
  });

  it("formats a missing value as a dash", () => {
    expect(formatProspectValue(null)).toBe("—");
    expect(formatProspectValue(1500)).toContain("1,500");
  });
});

describe("formatShortDate", () => {
  it("reads a timestamp in the workspace time zone", () => {
    expect(formatShortDate("2026-12-03T03:30:00.000Z")).toBe("2 dic 2026");
    expect(formatShortDate("2026-12-03T06:30:00.000Z")).toBe("3 dic 2026");
  });

  it("keeps a plain date and shows a dash when absent", () => {
    expect(formatShortDate("2026-12-02")).toBe("2 dic 2026");
    expect(formatShortDate(null)).toBe("—");
  });
});
