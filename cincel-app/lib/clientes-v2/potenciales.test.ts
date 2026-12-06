import { describe, expect, it } from "vitest";

import {
  draftOfRow,
  isStale,
  nationalPhone,
  normalizePotencialDraft,
  potencialesFiltersSearch,
  removePotencial,
  restorePotencial,
  validatePotencialDraft,
} from "@/lib/clientes-v2/potenciales";
import type { PotencialDraft, PotencialRow, PotencialesPageData } from "@/lib/types/clientes-v2";

const NOW = new Date("2026-12-06T12:00:00Z");

function row(id: string, over: Partial<PotencialRow> = {}): PotencialRow {
  return {
    id,
    name: `Potencial ${id}`,
    projectKind: "residencial",
    contactName: "Ana Pérez",
    contactPhone: "+52 55 1234 5678",
    contactEmail: "ana@example.com",
    estado: "en_revision",
    createdAt: "2026-12-01T00:00:00.000Z",
    lastActivityAt: "2026-12-02T00:00:00.000Z",
    ...over,
  };
}

const draft: PotencialDraft = {
  name: "Casa Lomas",
  projectKind: "residencial",
  contactName: null,
  phone: null,
  email: null,
  estado: "en_revision",
};

describe("validatePotencialDraft", () => {
  it("accepts the minimum: name, tipo and estado", () => {
    expect(validatePotencialDraft(draft)).toEqual({});
  });

  it("flags each field on its own", () => {
    const errors = validatePotencialDraft({ ...draft, name: "  ", phone: "123", email: "no-es-correo" });
    expect(Object.keys(errors).sort()).toEqual(["email", "name", "phone"]);
    expect(errors.name).toBe("Escribe el nombre del proyecto.");
  });

  it("takes a phone with separators as long as it has 10 digits", () => {
    expect(validatePotencialDraft({ ...draft, phone: "(55) 1234-5678" })).toEqual({});
  });
});

describe("normalizePotencialDraft", () => {
  it("trims and turns blanks into null", () => {
    expect(normalizePotencialDraft({ ...draft, name: " Casa Lomas ", contactName: "  ", phone: " 55 1234 5678 ", email: "" })).toEqual({
      ...draft,
      phone: "55 1234 5678",
      contactName: null,
      email: null,
    });
  });
});

describe("rows and the form", () => {
  it("removes the +52 prefix to edit and keeps the rest", () => {
    expect(nationalPhone("+52 55 1234 5678")).toBe("55 1234 5678");
    expect(nationalPhone(null)).toBeNull();
    expect(draftOfRow(row("a")).phone).toBe("55 1234 5678");
  });

  it("counts 30 days without activity as stale, falling back to the creation date", () => {
    expect(isStale(row("a", { lastActivityAt: "2026-10-01T00:00:00.000Z" }), NOW)).toBe(true);
    expect(isStale(row("a", { lastActivityAt: "2026-12-01T00:00:00.000Z" }), NOW)).toBe(false);
    expect(isStale(row("a", { lastActivityAt: null, createdAt: "2026-10-01T00:00:00.000Z" }), NOW)).toBe(true);
  });
});

describe("cache patches", () => {
  const data: PotencialesPageData = {
    kpis: { total: 3, enCotizacion: 1, seguimiento: 1, sinActividad: 1 },
    rows: [
      row("a"),
      row("b", { estado: "propuesta_enviada" }),
      row("c", { estado: "seguimiento", lastActivityAt: "2026-10-01T00:00:00.000Z" }),
    ],
  };

  it("removing a row moves the KPIs that counted it", () => {
    const next = removePotencial(data, "c", NOW);
    expect(next.rows.map((r) => r.id)).toEqual(["a", "b"]);
    expect(next.kpis).toEqual({ total: 2, enCotizacion: 1, seguimiento: 0, sinActividad: 0 });
  });

  it("restoring puts the row back where it was, with its KPIs", () => {
    const removed = removePotencial(data, "b", NOW);
    const back = restorePotencial(removed, data.rows[1], 1, NOW);
    expect(back).toEqual(data);
  });

  it("ignores an unknown id and a row that is already there", () => {
    expect(removePotencial(data, "zzz", NOW)).toBe(data);
    expect(restorePotencial(data, data.rows[0], 0, NOW)).toBe(data);
  });
});

describe("potencialesFiltersSearch", () => {
  it("writes the filters and keeps the section", () => {
    const search = potencialesFiltersSearch(
      { q: " casa ", tipoProyecto: "comercial", estado: null },
      new URLSearchParams("seccion=potenciales&estado=seguimiento"),
    );
    expect(new URLSearchParams(search).toString()).toBe("seccion=potenciales&q=casa&tipo=comercial");
  });
});
