import { describe, expect, it } from "vitest";
import { formatFichaDate, formatSurface } from "./ficha-format";

describe("formatFichaDate", () => {
  it("formats an ISO date as day, short month and year", () => {
    expect(formatFichaDate("2026-12-02")).toBe("2 dic 2026");
  });
  it("accepts a timestamp", () => {
    expect(formatFichaDate("2026-12-02T10:00:00Z")).toBe("2 dic 2026");
  });
  it("shows a dash without a valid date", () => {
    expect(formatFichaDate(null)).toBe("—");
    expect(formatFichaDate("")).toBe("—");
    expect(formatFichaDate("nope")).toBe("—");
  });
});

describe("formatSurface", () => {
  it("drops useless decimals", () => {
    expect(formatSurface("420.00")).toBe("420 m²");
    expect(formatSurface(420)).toBe("420 m²");
  });
  it("keeps real decimals and groups thousands", () => {
    expect(formatSurface("1234.5")).toBe("1,234.5 m²");
  });
  it("shows a dash when empty or not positive", () => {
    expect(formatSurface(null)).toBe("—");
    expect(formatSurface("0")).toBe("—");
  });
});
