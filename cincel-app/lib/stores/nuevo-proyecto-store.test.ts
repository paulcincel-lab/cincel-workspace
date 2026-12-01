import { beforeEach, describe, expect, it } from "vitest";

import { EMPTY_NEW_PROJECT_DRAFT } from "@/lib/types/proyectos-v2";

import { resetNuevoProyecto, useNuevoProyectoStore } from "./nuevo-proyecto-store";

describe("nuevo proyecto store", () => {
  beforeEach(() => resetNuevoProyecto());

  it("starts on step 1 with an empty draft", () => {
    const s = useNuevoProyectoStore.getState();
    expect(s.step).toBe("info");
    expect(s.draft).toEqual(EMPTY_NEW_PROJECT_DRAFT);
    expect(s.coverFile).toBeNull();
  });

  it("patches the draft and keeps the other fields", () => {
    useNuevoProyectoStore.getState().patchDraft({ name: "Casa" });
    useNuevoProyectoStore.getState().patchDraft({ scope: "diseno" });
    expect(useNuevoProyectoStore.getState().draft).toMatchObject({ name: "Casa", scope: "diseno", clientId: null });
  });

  it("reset (Cancelar or a successful create) clears the draft and goes back to step 1", () => {
    const s = useNuevoProyectoStore.getState();
    s.patchDraft({ name: "Casa" });
    s.setStep("equipo");
    s.setStartTouched(true);
    useNuevoProyectoStore.getState().reset();
    expect(useNuevoProyectoStore.getState()).toMatchObject({ step: "info", startTouched: false, draft: EMPTY_NEW_PROJECT_DRAFT });
  });
});
