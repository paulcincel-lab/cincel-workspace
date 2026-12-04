import { describe, expect, it } from "vitest";
import { nameInitials } from "./initials";

describe("nameInitials", () => {
  it("skips digits and punctuation", () => {
    expect(nameInitials("02 - Modelado 3D")).toBe("MD");
    expect(nameInitials("2026 Casa Lomas")).toBe("CL");
    expect(nameInitials("(Casa) -- Lomas")).toBe("CL");
  });

  it("uses the first and last word", () => {
    expect(nameInitials("Ana María López")).toBe("AL");
    expect(nameInitials("ana lópez")).toBe("AL");
  });

  it("uses two letters of a single word", () => {
    expect(nameInitials("Ana")).toBe("AN");
    expect(nameInitials("12 Ana")).toBe("AN");
    expect(nameInitials("A")).toBe("A");
  });

  it("falls back to a placeholder without letters", () => {
    expect(nameInitials("")).toBe("?");
    expect(nameInitials("  ")).toBe("?");
    expect(nameInitials("02 - 3")).toBe("?");
  });
});
