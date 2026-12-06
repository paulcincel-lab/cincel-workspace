import { describe, expect, it } from "vitest";

import type { ClienteContactoPrincipal } from "@/lib/types/clientes-v2";

import {
  clienteFichaHref,
  contactoDraftError,
  contactosAfterMakePrimary,
  contactosAfterRemove,
  contactosAfterSave,
  filesCountLabel,
  formatFichaDate,
  formatProjectRange,
  formatRelationSince,
  formatSurface,
  mailtoHref,
  parseFichaTab,
  projectsCountLabel,
  sortContactos,
  telHref,
  websiteHref,
  websiteLabel,
} from "./ficha-format";

const A: ClienteContactoPrincipal = { id: "a", name: "Raymond Pérez", role: "Head of Facilities", phone: "55 1", email: "r@x.mx", isPrimary: true };
const B: ClienteContactoPrincipal = { id: "b", name: "Mariana Salazar", role: null, phone: null, email: null, isPrimary: false };

describe("tabs", () => {
  it("parses ?tab= and falls back to resumen", () => {
    expect(parseFichaTab("notas")).toBe("notas");
    expect(parseFichaTab(["documentos", "x"])).toBe("documentos");
    expect(parseFichaTab("otra")).toBe("resumen");
    expect(parseFichaTab(undefined)).toBe("resumen");
  });

  it("builds the tab links", () => {
    expect(clienteFichaHref("c1")).toBe("/clientes/c1");
    expect(clienteFichaHref("c1", "contactos")).toBe("/clientes/c1?tab=contactos");
  });
});

describe("dates and numbers", () => {
  it("formats dates with the year in the workspace zone", () => {
    expect(formatFichaDate("2024-03-15")).toBe("15 mar 2024");
    expect(formatFichaDate("2026-12-12T18:00:00.000Z")).toBe("12 dic 2026");
    expect(formatFichaDate(null)).toBe("—");
    expect(formatFichaDate("nope")).toBe("—");
  });

  it("formats the start of the relationship", () => {
    expect(formatRelationSince("2024-03-01")).toBe("Marzo 2024");
    expect(formatRelationSince(null)).toBe("—");
  });

  it("formats a project range", () => {
    expect(formatProjectRange("2026-09-01", "2026-10-30")).toBe("sep 2026 – oct 2026");
    expect(formatProjectRange("2026-09-01", null)).toBe("sep 2026");
    expect(formatProjectRange(null, null)).toBe("—");
  });

  it("formats surface and counts", () => {
    expect(formatSurface(158)).toBe("158 m²");
    expect(formatSurface(1200)).toBe("1,200 m²");
    expect(formatSurface(null)).toBeNull();
    expect(projectsCountLabel(1)).toBe("1 proyecto");
    expect(projectsCountLabel(3)).toBe("3 proyectos");
    expect(filesCountLabel(1)).toBe("1 archivo");
    expect(filesCountLabel(6)).toBe("6 archivos");
  });
});

describe("links", () => {
  it("builds mailto and tel", () => {
    expect(mailtoHref(" a@b.mx ")).toBe("mailto:a@b.mx");
    expect(mailtoHref("")).toBeNull();
    expect(telHref("+52 55 5283 9400")).toBe("tel:+525552839400");
    expect(telHref(null)).toBeNull();
  });

  it("accepts a website with or without scheme and refuses other schemes", () => {
    expect(websiteHref("www.platzi.com")).toBe("https://www.platzi.com/");
    expect(websiteHref("http://x.mx/a")).toBe("http://x.mx/a");
    expect(websiteHref("javascript:alert(1)")).toBeNull();
    expect(websiteHref(null)).toBeNull();
    expect(websiteLabel("https://www.platzi.com/")).toBe("www.platzi.com");
  });
});

describe("contact list edits", () => {
  it("sorts the principal first", () => {
    expect(sortContactos([B, A]).map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("adds a contact and keeps one principal", () => {
    const list = contactosAfterSave([A, B], null, { name: " Nuevo ", role: "", email: "", phone: "", isPrimary: true });
    expect(list).toHaveLength(3);
    expect(list[2]).toMatchObject({ name: "Nuevo", role: null, isPrimary: true });
    expect(list.filter((p) => p.isPrimary)).toHaveLength(1);
  });

  it("edits a contact in place", () => {
    const list = contactosAfterSave([A, B], "b", { name: "Mariana S.", role: "Ops", email: "m@x.mx", phone: "", isPrimary: false });
    expect(list.map((p) => p.id)).toEqual(["a", "b"]);
    expect(list[1]).toMatchObject({ name: "Mariana S.", role: "Ops", email: "m@x.mx", phone: null });
    expect(list[0].isPrimary).toBe(true);
  });

  it("removes and makes primary", () => {
    expect(contactosAfterRemove([A, B], "a").map((p) => p.id)).toEqual(["b"]);
    const list = contactosAfterMakePrimary([A, B], "b");
    expect(list.map((p) => p.isPrimary)).toEqual([false, true]);
  });

  it("validates the draft", () => {
    const ok = { name: "A", role: "", email: "", phone: "", isPrimary: false };
    expect(contactoDraftError(ok)).toBeNull();
    expect(contactoDraftError({ ...ok, name: " " })).toBe("El nombre es obligatorio.");
    expect(contactoDraftError({ ...ok, email: "nope" })).toBe("El correo no es válido.");
  });
});
