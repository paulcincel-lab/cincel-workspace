import { describe, expect, it } from "vitest";

import {
  clienteEstado,
  encodeClientesCursor,
  escapeLike,
  pageOf,
  parseClientesCursor,
  toClienteRow,
  type ClienteDbRow,
} from "@/lib/clientes-v2/list";
import { CLIENTES_PAGE_SIZE } from "@/lib/types/clientes-v2";

const dbRow: ClienteDbRow = {
  id: "c1",
  name: "Platzi",
  legal_name: "Platzi, S.A. de C.V.",
  kind: "empresa",
  industry: "Educación",
  project_count: 3,
  estado: "en_curso",
  since: "2024-03-05",
  lp_id: "p1",
  lp_name: "Reforma 373",
  lp_cover_updated_at: new Date("2026-01-01T00:00:00Z"),
  lp_cover_drive_file_id: null,
  lp_photos_folder_id: null,
};

describe("clienteEstado (D3)", () => {
  it("is activo without projects", () => {
    expect(clienteEstado({ projectCount: 0, latestStatus: null, hasActiveProject: false })).toBe("activo");
  });
  it("is en curso when the latest project is en curso", () => {
    expect(clienteEstado({ projectCount: 2, latestStatus: "activo", hasActiveProject: true })).toBe("en_curso");
  });
  it("is activo when another project is en curso", () => {
    expect(clienteEstado({ projectCount: 2, latestStatus: "completado", hasActiveProject: true })).toBe("activo");
  });
  it("follows the latest project otherwise", () => {
    expect(clienteEstado({ projectCount: 1, latestStatus: "pausado", hasActiveProject: false })).toBe("en_pausa");
    expect(clienteEstado({ projectCount: 1, latestStatus: "completado", hasActiveProject: false })).toBe("terminado");
    expect(clienteEstado({ projectCount: 1, latestStatus: "cancelado", hasActiveProject: false })).toBe("terminado");
  });
});

describe("cursor and paging", () => {
  it("round-trips and ignores a malformed cursor", () => {
    expect(parseClientesCursor(encodeClientesCursor(100))).toBe(100);
    expect(parseClientesCursor(null)).toBe(0);
    expect(parseClientesCursor("x; drop")).toBe(0);
  });
  it("gives a next cursor only with one more row than the page", () => {
    const rows = Array.from({ length: CLIENTES_PAGE_SIZE + 1 }, (_, i) => i);
    const first = pageOf(rows, 0);
    expect(first.page).toHaveLength(CLIENTES_PAGE_SIZE);
    expect(first.nextCursor).toBe(`o${CLIENTES_PAGE_SIZE}`);
    expect(pageOf(rows.slice(0, 3), 0).nextCursor).toBeNull();
  });
});

describe("toClienteRow", () => {
  it("maps the row and builds the cached cover URL", () => {
    const row = toClienteRow(dbRow, true);
    expect(row).toMatchObject({
      id: "c1",
      legalName: "Platzi, S.A. de C.V.",
      projectCount: 3,
      lastProject: { id: "p1", name: "Reforma 373" },
      relationSince: "2024-03-05",
    });
    expect(row.coverUrl).toMatch(/^\/api\/proyectos\/p1\/cover\?w=128&v=\d+$/);
  });
  it("falls back to initials without a cover and hides projects without canViewProjects", () => {
    expect(toClienteRow({ ...dbRow, lp_cover_updated_at: null }, true).coverUrl).toBeNull();
    const hidden = toClienteRow(dbRow, false);
    expect(hidden.lastProject).toBeNull();
    expect(hidden.coverUrl).toBeNull();
  });
});

describe("escapeLike", () => {
  it("escapes wildcards", () => {
    expect(escapeLike("50%_a\\")).toBe("50\\%\\_a\\\\");
  });
});
