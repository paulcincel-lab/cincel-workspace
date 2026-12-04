import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { EMPTY_NEW_PROJECT_DRAFT } from "@/lib/types/proyectos-v2";
import type { ProjectCreateStartOptions } from "@/lib/types/core";

import { CoverField, InfoFields, StartFields, TeamFields } from "./NuevoProyectoFields";

afterEach(cleanup);

const clients = [{ id: "c1", name: "Familia Ruiz" }];
const staff = [{ id: "s1", name: "Ana López" }];
const patch = vi.fn();

const options = {
  defaultWorkflowId: "w1",
  etapas: [{ id: "w1", name: "Presale", phases: [{ id: "p1", name: "Anteproyecto", templateCount: 4 }] }],
  flows: [
    { id: "f1", name: "Predeterminado", isDefault: true, defaultWorkflowId: "w1", workflowIds: ["w1"] },
    { id: "f2", name: "Otro", isDefault: false, defaultWorkflowId: "w1", workflowIds: ["w1"] },
  ],
} as unknown as ProjectCreateStartOptions;

describe("Nuevo proyecto accessible names", () => {
  it("names every control of step 1", () => {
    render(
      <InfoFields
        draft={{ ...EMPTY_NEW_PROJECT_DRAFT, projectKind: "otro" }}
        errors={{}}
        patch={patch}
        clients={clients}
        staff={staff}
        showAdminFields
        surfaceText=""
        setSurfaceText={vi.fn()}
      />,
    );
    for (const name of [
      "Nombre del proyecto",
      "¿Qué tipo de proyecto es?",
      "Calle y número",
      "Ciudad",
      "Estado",
      "Superficie aprox.",
      "Inicio estimado",
      "Entrega estimada",
      "Descripción",
    ]) {
      // Required fields append an aria-hidden asterisk to the label text.
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      expect(screen.getByLabelText(new RegExp(`^${escaped}( \\*)?$`))).toBeTruthy();
    }
    for (const name of ["Cliente", "Alcance", "Quién trajo el proyecto"]) {
      expect(screen.getByRole("combobox", { name })).toBeTruthy();
    }
    const kinds = screen.getByRole("radiogroup", { name: "Tipo de proyecto" });
    expect(kinds).toBeTruthy();
    for (const name of ["Residencial", "Comercial", "Oficinas", "Otro"]) {
      expect(screen.getByRole("radio", { name })).toBeTruthy();
    }
  });

  it("names the etapa radios, the flow select and the fases", () => {
    render(<StartFields options={options} draft={{ ...EMPTY_NEW_PROJECT_DRAFT, initialWorkflowId: "w1" }} errors={{}} patch={patch} withPhases />);
    expect(screen.getByRole("combobox", { name: "Flujo" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Presale" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Ninguna" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Anteproyecto · 4 tareas" })).toBeTruthy();
  });

  it("names the team pickers and the cover input", () => {
    render(
      <>
        <TeamFields draft={EMPTY_NEW_PROJECT_DRAFT} errors={{}} patch={patch} staff={staff} />
        <CoverField file={null} onFile={vi.fn()} />
      </>,
    );
    for (const name of ["Responsable", "Coordinador", "Equipo de apoyo"]) {
      expect(screen.getByRole("combobox", { name })).toBeTruthy();
    }
    expect(screen.getByLabelText("Elegir archivos", { selector: "input" })).toBeTruthy();
  });
});
