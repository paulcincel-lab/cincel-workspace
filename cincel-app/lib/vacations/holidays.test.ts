// @vitest-environment node
import { describe, expect, it } from "vitest";

import { isIsoDate, lftHolidays, nthWeekdayOfMonth, parseHolidayImport } from "@/lib/vacations/holidays";

describe("lftHolidays", () => {
  it("applies the primer y tercer lunes rules in 2026", () => {
    const byName = (word: string) => lftHolidays(2026).find((h) => h.name.includes(word))?.date;
    expect(byName("Constitución")).toBe("2026-02-02");
    expect(byName("Benito Juárez")).toBe("2026-03-16");
    expect(byName("Revolución")).toBe("2026-11-16");
  });

  it("lists the fixed dates sorted, all statutory and whole days", () => {
    const rows = lftHolidays(2026);
    expect(rows.map((r) => r.date)).toEqual([
      "2026-01-01",
      "2026-02-02",
      "2026-03-16",
      "2026-05-01",
      "2026-09-16",
      "2026-11-16",
      "2026-12-25",
    ]);
    expect(rows.every((r) => r.kind === "ley" && !r.halfDay)).toBe(true);
  });

  it("adds 1 de octubre every six years from 1994", () => {
    expect(lftHolidays(2024).some((h) => h.date === "2024-10-01")).toBe(true);
    expect(lftHolidays(2030).some((h) => h.date === "2030-10-01")).toBe(true);
    expect(lftHolidays(2026).some((h) => h.date === "2026-10-01")).toBe(false);
  });

  it("finds the nth weekday", () => {
    expect(nthWeekdayOfMonth(2026, 2, 1, 1)).toBe(2);
    expect(nthWeekdayOfMonth(2027, 2, 1, 1)).toBe(1);
  });
});

describe("parseHolidayImport", () => {
  it("reads both date formats, half days and skips the header", () => {
    const { rows, errors } = parseHolidayImport("fecha,nombre,medio\n2026-12-24,Nochebuena,medio\n31/12/2026,Fin de año\n");
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      { date: "2026-12-24", name: "Nochebuena", kind: "empresa", halfDay: true },
      { date: "2026-12-31", name: "Fin de año", kind: "empresa", halfDay: false },
    ]);
  });

  it("reports bad dates, missing names and repeats by line", () => {
    const { rows, errors } = parseHolidayImport("2026-13-40,X\n2026-12-24\n2026-12-25,A\n2026-12-25,B");
    expect(rows).toHaveLength(1);
    expect(errors).toHaveLength(3);
    expect(errors[0]).toContain("Línea 1");
  });

  it("validates real dates only", () => {
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
  });
});
