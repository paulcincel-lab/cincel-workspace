import { describe, expect, it } from "vitest";

import {
  DEFAULT_PERSONAS_FILTERS,
  parsePersonasFilters,
  personaHref,
  personasFiltersSearch,
  personasHref,
} from "./url";

describe("parsePersonasFilters", () => {
  it("defaults to everyone", () => {
    expect(parsePersonasFilters({})).toEqual(DEFAULT_PERSONAS_FILTERS);
  });

  it("reads q, área and estado", () => {
    expect(parsePersonasFilters({ q: "  ana ", area: "Diseño", estado: "vacaciones" })).toEqual({
      q: "ana",
      area: "Diseño",
      estado: "vacaciones",
    });
  });

  it("falls back to the defaults on an invalid estado", () => {
    expect(parsePersonasFilters({ estado: "nada", area: "Diseño" })).toEqual(DEFAULT_PERSONAS_FILTERS);
  });

  it("takes the first of a repeated param", () => {
    expect(parsePersonasFilters({ area: ["Presale", "Diseño"] }).area).toBe("Presale");
  });
});

describe("personasFiltersSearch", () => {
  it("leaves the defaults out", () => {
    expect(personasFiltersSearch(DEFAULT_PERSONAS_FILTERS)).toBe("");
    expect(personasHref(DEFAULT_PERSONAS_FILTERS)).toBe("/personas");
  });

  it("writes the filters and keeps the other params", () => {
    const search = personasFiltersSearch(
      { q: "ana", area: "Diseño", estado: "activos" },
      new URLSearchParams("estilo=visual&q=old"),
    );
    const params = new URLSearchParams(search);
    expect(params.get("estilo")).toBe("visual");
    expect(params.get("q")).toBe("ana");
    expect(params.get("area")).toBe("Diseño");
    expect(params.get("estado")).toBe("activos");
  });

  it("round-trips through parse", () => {
    const filters = { q: "ñandú", area: "Construcción", estado: "vacaciones" as const };
    const params = Object.fromEntries(new URLSearchParams(personasFiltersSearch(filters)));
    expect(parsePersonasFilters(params)).toEqual(filters);
  });
});

describe("personaHref", () => {
  it("opens the existing profile route", () => {
    expect(personaHref("abc")).toBe("/personas/equipo/abc");
  });
});
