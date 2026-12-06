import { describe, expect, it } from "vitest";

import {
  clienteHref,
  clientesSeccionHref,
  parseArchivadosFilters,
  parseClienteTab,
  parseClientesFilters,
  parseClientesSeccion,
  parsePotencialesFilters,
  personasClientesRedirect,
} from "./url";

describe("clientes url", () => {
  it("opens Activos unless the section is known", () => {
    expect(parseClientesSeccion(undefined)).toBe("activos");
    expect(parseClientesSeccion("otra")).toBe("activos");
    expect(parseClientesSeccion("potenciales")).toBe("potenciales");
    expect(parseClientesSeccion(["archivados", "x"])).toBe("archivados");
  });

  it("builds the section and client hrefs", () => {
    expect(clientesSeccionHref("activos")).toBe("/clientes");
    expect(clientesSeccionHref("archivados")).toBe("/clientes?seccion=archivados");
    expect(clienteHref("abc")).toBe("/clientes/abc");
    expect(clienteHref("abc", "notas")).toBe("/clientes/abc?tab=notas");
  });

  it("opens Resumen unless the tab is known", () => {
    expect(parseClienteTab(undefined)).toBe("resumen");
    expect(parseClienteTab("zzz")).toBe("resumen");
    expect(parseClienteTab("documentos")).toBe("documentos");
  });

  it("parses the filters with defaults and drops invalid values", () => {
    expect(parseClientesFilters({})).toEqual({
      q: "",
      estado: null,
      tipo: null,
      giro: null,
      orderBy: "name",
      orderDir: "asc",
    });
    expect(parseClientesFilters({ q: " ana ", estado: "en_curso", tipo: "empresa", orden: "since", dir: "desc" })).toMatchObject({
      q: "ana",
      estado: "en_curso",
      tipo: "empresa",
      orderBy: "since",
      orderDir: "desc",
    });
    expect(parseClientesFilters({ estado: "nope" }).estado).toBeNull();
    expect(parsePotencialesFilters({ tipo: "residencial", estado: "x" })).toMatchObject({ estado: null });
    expect(parseArchivadosFilters({ q: "a", giro: "Retail" })).toEqual({ q: "a", giro: "Retail" });
  });

  it("redirects the old Personas route to the list or the client page", () => {
    expect(personasClientesRedirect({})).toBe("/clientes");
    expect(personasClientesRedirect({ contacto: "c1" })).toBe("/clientes/c1");
    expect(personasClientesRedirect({ contacto: ["c2"] })).toBe("/clientes/c2");
    expect(personasClientesRedirect({ contacto: " " })).toBe("/clientes");
  });
});
