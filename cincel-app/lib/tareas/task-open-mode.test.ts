import { describe, expect, it } from "vitest";

import { DEFAULT_TASK_OPEN_MODE, resolveTaskOpenMode } from "./task-open-mode";

describe("resolveTaskOpenMode", () => {
  it("uses the viewer's choice, else the org default, else the panel", () => {
    expect(resolveTaskOpenMode("ventana", "panel")).toBe("ventana");
    expect(resolveTaskOpenMode(null, "ventana")).toBe("ventana");
    expect(resolveTaskOpenMode(undefined, undefined)).toBe("panel");
    expect(DEFAULT_TASK_OPEN_MODE).toBe("panel");
  });
});
