import { describe, expect, it } from "vitest";

import { formatMediumDateTime, formatWorkspaceDate } from "./zoned-formatters";

describe("formatWorkspaceDate", () => {
  const short = { day: "numeric", month: "short" } as const;

  it("reads a timestamp near midnight in the workspace time zone, not UTC", () => {
    // 21:30 of Dec 2 in Mexico City, already Dec 3 in UTC.
    expect(formatWorkspaceDate("2026-12-03T03:30:00.000Z", short)).toBe("2 dic");
    // 00:30 of Dec 3 in Mexico City.
    expect(formatWorkspaceDate("2026-12-03T06:30:00.000Z", short)).toBe("3 dic");
  });

  it("keeps a plain date on its own calendar day", () => {
    expect(formatWorkspaceDate("2026-12-02", short)).toBe("2 dic");
  });

  it("is null for an unreadable value", () => {
    expect(formatWorkspaceDate("nope", short)).toBeNull();
  });
});

describe("formatMediumDateTime", () => {
  it("uses the workspace time zone", () => {
    expect(formatMediumDateTime(new Date("2026-12-03T03:30:00.000Z"))).toContain("2 dic 2026");
  });
});
