import { describe, expect, it } from "vitest";

import { buildSkillSuggestions, filterSuggestions, foldSkill, moveSkill } from "./skills";

describe("habilidades helpers", () => {
  it("folds case and accents", () => {
    expect(foldSkill("  Diseño Gráfico ")).toBe("diseno grafico");
  });

  it("suggests team labels the person lacks, most used first, one per folded label", () => {
    const team = ["Revit", "revit", "Renders 3D", "Diseño", "diseno", "Diseño", "AutoCAD", "Excel"];
    const own = [{ label: "excel" }];
    expect(buildSkillSuggestions(team, own)).toEqual(["Diseño", "Revit", "AutoCAD", "Renders 3D"]);
  });

  it("limits and ignores blanks", () => {
    expect(buildSkillSuggestions(["a", " ", "b", "c"], [], 2)).toEqual(["a", "b"]);
  });

  it("filters suggestions by what is typed", () => {
    expect(filterSuggestions(["Diseño", "Revit"], "DISE")).toEqual(["Diseño"]);
    expect(filterSuggestions(["Diseño", "Revit"], "")).toEqual(["Diseño", "Revit"]);
  });

  it("moves a skill and stays at the edges", () => {
    expect(moveSkill(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveSkill(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
    expect(moveSkill(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
  });
});
