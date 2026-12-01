import { describe, expect, it } from "vitest";

import { changedPolicyCount, parseHomeDays, parseOptionalNumber, parseRadius } from "@/lib/time-tracking/work-location-form";
import { DEFAULT_WORK_LOCATION_SETTINGS } from "@/lib/time-tracking/work-location-settings";

describe("work location form helpers", () => {
  it("counts the changed settings", () => {
    const saved = DEFAULT_WORK_LOCATION_SETTINGS;
    expect(changedPolicyCount(saved, saved)).toBe(0);
    expect(
      changedPolicyCount(saved, { ...saved, ask: "siempre", verify: { enabled: true, requireForOficinaObra: false }, visibility: "lideres" }),
    ).toBe(3);
  });

  it("parses optional numbers, accepting a comma", () => {
    expect(parseOptionalNumber("")).toBeNull();
    expect(parseOptionalNumber(" 19,4 ")).toBe(19.4);
    expect(parseOptionalNumber("abc")).toBeUndefined();
  });

  it("limits the radius to 10-5000 whole meters", () => {
    expect(parseRadius("150")).toBe(150);
    for (const bad of ["", "9", "5001", "10.5", "x"]) expect(parseRadius(bad)).toBeUndefined();
  });

  it("limits home office days to 0-7 or empty", () => {
    expect(parseHomeDays("")).toBeNull();
    expect(parseHomeDays("0")).toBe(0);
    expect(parseHomeDays("7")).toBe(7);
    for (const bad of ["8", "-1", "1.5", "x"]) expect(parseHomeDays(bad)).toBeUndefined();
  });
});
