import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/clientes-v2/flags", () => ({ CLIENTES_V2_ENABLED: true }));

import { legacyRedirectTarget } from "./legacy-redirects";

describe("legacy redirects with Clientes v2 on", () => {
  it("leaves /clientes as a real page", () => {
    expect(legacyRedirectTarget("/clientes")).toBeNull();
  });

  it("still sends /directorio to the old Personas route, which redirects to /clientes", () => {
    expect(legacyRedirectTarget("/directorio")).toBe("/personas/clientes");
  });
});
