import { describe, expect, it } from "vitest";

import {
  DEFAULT_CLIENTES_FILTERS,
  clienteEstadoVariant,
  clientesFiltersSearch,
  hasClientesFilters,
  projectCountText,
} from "@/lib/clientes-v2/list-view";
import { parseClientesFilters } from "@/lib/clientes-v2/url";

describe("clientesFiltersSearch", () => {
  it("leaves defaults out and keeps the section param", () => {
    expect(clientesFiltersSearch(DEFAULT_CLIENTES_FILTERS, new URLSearchParams("seccion=activos"))).toBe("seccion=activos");
  });

  it("writes every active filter and replaces the old ones", () => {
    const search = clientesFiltersSearch(
      { q: " Plat ", estado: "en_pausa", tipo: "empresa", giro: "Educación", orderBy: "since", orderDir: "desc" },
      new URLSearchParams("q=old&estado=activo"),
    );
    const params = new URLSearchParams(search);
    expect(params.get("q")).toBe("Plat");
    expect(params.get("estado")).toBe("en_pausa");
    expect(params.get("tipo")).toBe("empresa");
    expect(params.get("giro")).toBe("Educación");
    expect(params.get("orden")).toBe("since");
    expect(params.get("dir")).toBe("desc");
  });

  it("round-trips through parseClientesFilters", () => {
    const filters = { q: "a", estado: "terminado", tipo: "particular", giro: "Retail", orderBy: "projects", orderDir: "desc" } as const;
    const search = clientesFiltersSearch(filters, new URLSearchParams());
    const params = Object.fromEntries(new URLSearchParams(search));
    expect(parseClientesFilters(params)).toMatchObject(filters);
  });
});

describe("hasClientesFilters", () => {
  it("is false for the defaults and for a blank search", () => {
    expect(hasClientesFilters(DEFAULT_CLIENTES_FILTERS)).toBe(false);
    expect(hasClientesFilters({ ...DEFAULT_CLIENTES_FILTERS, q: "  " })).toBe(false);
  });
  it("is true with any filter", () => {
    expect(hasClientesFilters({ ...DEFAULT_CLIENTES_FILTERS, giro: "Retail" })).toBe(true);
  });
});

describe("copy and badge helpers", () => {
  it("pluralizes proyectos", () => {
    expect(projectCountText(1)).toBe("1 proyecto");
    expect(projectCountText(0)).toBe("0 proyectos");
    expect(projectCountText(3)).toBe("3 proyectos");
  });
  it("maps every estado to a theme variant", () => {
    expect(clienteEstadoVariant("activo")).toBe("success");
    expect(clienteEstadoVariant("en_curso")).toBe("secondary");
    expect(clienteEstadoVariant("en_pausa")).toBe("warning");
    expect(clienteEstadoVariant("terminado")).toBe("outline");
  });
});
