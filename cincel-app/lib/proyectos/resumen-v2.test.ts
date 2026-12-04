import { describe, expect, it } from "vitest";

import {
  clientFacts,
  headerSubtitle,
  infoFacts,
  loadLevelOfPct,
  longDate,
  projectStatusBadge,
  resumenActivity,
  resumenClientCard,
  resumenInfo,
  resumenTeamLoadLevel,
  tareasChipHref,
} from "@/lib/proyectos/resumen-v2";
import { ETAPAS, fixtureProject, fixtureSummaryInput, HISTORY_EVENTS } from "@/tests/unit/fixtures/project-summary";

describe("Resumen v2 view models", () => {
  it("formats a long date and leaves out a bad one", () => {
    expect(longDate("2027-04-30")).toBe("30 abr 2027");
    expect(longDate(null)).toBe("");
    expect(longDate("pronto")).toBe("");
  });

  it("derives the key facts from the project without server info", () => {
    const info = resumenInfo(fixtureSummaryInput());
    const facts = infoFacts(info);
    expect(facts.map((f) => f.key)).toEqual(["tipo", "direccion", "inicio", "entrega", "responsable"]);
    expect(facts.find((f) => f.key === "direccion")?.value).toBe("Av. Reforma 10, CDMX");
    expect(facts.find((f) => f.key === "entrega")?.value).toBe("29 ene 2027");
  });

  it("prefers the server info and shows kind, surface, scope and description", () => {
    const data = fixtureSummaryInput({
      info: {
        projectKind: "otro",
        projectType: "Galería",
        surfaceM2: 120.5,
        scope: "diseno_construccion",
        description: "  Remodelación completa  ",
        addressStreet: null,
        addressCity: "CDMX",
        addressState: null,
        startDate: null,
        endDate: null,
        managerName: null,
      },
    });
    const facts = infoFacts(resumenInfo(data));
    expect(facts.map((f) => [f.key, f.value])).toEqual([
      ["tipo", "Galería"],
      ["superficie", "120.5 m²"],
      ["alcance", "Diseño y construcción"],
      ["direccion", "CDMX"],
      ["descripcion", "Remodelación completa"],
    ]);
    expect(infoFacts({ ...resumenInfo(data), projectKind: "comercial", projectType: null }).find((f) => f.key === "tipo")?.value).toBe("Comercial");
    expect(infoFacts({ ...resumenInfo(data), projectKind: "oficinas", projectType: "Oficinas" }).find((f) => f.key === "tipo")?.value).toBe("Oficinas");
    expect(infoFacts({ ...resumenInfo(data), projectKind: "oficinas", projectType: " oficinas " }).find((f) => f.key === "tipo")?.value).toBe("Oficinas");
  });

  it("builds the Cliente card only with access to the contacts", () => {
    expect(resumenClientCard(fixtureSummaryInput({ showClientContacts: false }))).toBeNull();
    const card = resumenClientCard(fixtureSummaryInput({ showClientContacts: true }));
    expect(card?.name).toBe("Grupo Espinopapa");
    const sent = resumenClientCard(
      fixtureSummaryInput({
        showClientContacts: true,
        clientCard: { clientId: "c1", name: "Grupo", contactName: "Ana", email: "ana@x.mx", phone: "55 1234 5678" },
      }),
    );
    expect(clientFacts(sent!).map((f) => [f.key, f.href])).toEqual([
      ["contacto", null],
      ["correo", "mailto:ana@x.mx"],
      ["telefono", "tel:5512345678"],
    ]);
    expect(resumenClientCard(fixtureSummaryInput({ showClientContacts: true, clientCard: null }))).toBeNull();
    expect(resumenClientCard({ ...fixtureSummaryInput({ showClientContacts: true }), project: fixtureProject({ client: null }) })).toBeNull();
  });

  it("maps the team load to Baja, Media and Alta (P10)", () => {
    expect(loadLevelOfPct(59)).toBe("baja");
    expect(loadLevelOfPct(60)).toBe("media");
    expect(loadLevelOfPct(90)).toBe("media");
    expect(loadLevelOfPct(91)).toBe("alta");
    const teamLoad = { s1: { loadPct: 100, openTotal: 10, capacity: 10 }, s2: { loadPct: 90, openTotal: 9, capacity: 10 }, s3: { loadPct: 0, openTotal: 0, capacity: 0 } };
    expect(resumenTeamLoadLevel({ teamLoad }, ["s1", "s2", "s3"])).toBe("alta");
    expect(resumenTeamLoadLevel({ teamLoad }, ["s3"])).toBeNull();
    expect(resumenTeamLoadLevel({ teamLoad, teamLoadLevel: "baja" }, ["s1"])).toBe("baja");
    expect(resumenTeamLoadLevel({ teamLoad, teamLoadLevel: null }, ["s1"])).toBeNull();
  });

  it("names the header status, subtitle and chip links", () => {
    expect(projectStatusBadge("activo")?.label).toBe("En curso");
    expect(projectStatusBadge("pausado")?.label).toBe("En pausa");
    expect(projectStatusBadge("completado")?.label).toBe("Terminado");
    expect(projectStatusBadge("cancelado")).toBeNull();
    expect(headerSubtitle({ clientName: "Grupo", endDate: "2027-04-30" })).toBe("Grupo · Entrega final: 30 abr 2027");
    expect(headerSubtitle({ clientName: null, endDate: null })).toBe("");
    expect(tareasChipHref("p 1", "vencidas")).toBe("/tareas?proyecto=p%201&mostrar=vencidas");
    expect(tareasChipHref("p1", "abiertas")).toBe("/tareas?proyecto=p1&mostrar=abiertas");
  });

  it("shows three lines of activity from the server feed, else from the bitácora", () => {
    const now = new Date("2026-11-06T18:00:00.000Z");
    const entries = Array.from({ length: 5 }, (_, i) => ({
      id: `e${i}`,
      at: "2026-11-06T12:00:00.000Z",
      actorName: i === 0 ? null : "Ana",
      text: `hizo ${i}`,
      kind: "tarea" as const,
      href: null,
    }));
    const fromServer = resumenActivity(fixtureSummaryInput({ activity: entries }), HISTORY_EVENTS, now);
    expect(fromServer).toHaveLength(3);
    expect(fromServer[0]).toMatchObject({ actor: "Sistema", text: "hizo 0" });
    const derived = resumenActivity({ activity: undefined, etapaCatalog: ETAPAS }, HISTORY_EVENTS, now);
    expect(derived.length).toBeLessThanOrEqual(3);
    expect(derived.length).toBeGreaterThan(0);
  });
});
