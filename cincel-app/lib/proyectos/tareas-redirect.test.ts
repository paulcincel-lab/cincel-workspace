import { describe, expect, it } from "vitest";

import { projectTareasRedirectHref } from "./tareas-redirect";

const ID = "7b1b6f0e-0c3e-4a64-9a43-5c1f0e0a1111";

describe("projectTareasRedirectHref", () => {
  it("goes to /tareas filtered by the project", () => {
    expect(projectTareasRedirectHref(ID)).toBe(`/tareas?proyecto=${ID}`);
  });

  it("maps estado to the equivalent /tareas filter", () => {
    expect(projectTareasRedirectHref(ID, { estado: "abiertas" })).toBe(`/tareas?proyecto=${ID}&mostrar=abiertas`);
    expect(projectTareasRedirectHref(ID, { estado: "vencidas" })).toBe(`/tareas?proyecto=${ID}&mostrar=en_retraso`);
    expect(projectTareasRedirectHref(ID, { estado: "completadas" })).toBe(`/tareas?proyecto=${ID}&estado=completado`);
    expect(projectTareasRedirectHref(ID, { estado: "todas" })).toBe(`/tareas?proyecto=${ID}`);
  });

  it("carries the responsable and the search, except 'sin asignar'", () => {
    const staff = "11111111-2222-4333-8444-555555555555";
    expect(projectTareasRedirectHref(ID, { responsable: staff, q: " losa " })).toBe(
      `/tareas?responsable=${staff}&proyecto=${ID}&q=losa`,
    );
    expect(projectTareasRedirectHref(ID, { responsable: "sin" })).toBe(`/tareas?proyecto=${ID}`);
  });
});
