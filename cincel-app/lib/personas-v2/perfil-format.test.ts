import { describe, expect, it } from "vitest";

import {
  antiguedadLabel,
  availablePercent,
  daysLabel,
  emergencyContactLine,
  formatAbsenceRange,
  formatBirthday,
  formatProfileDate,
  profileInitials,
} from "./perfil-format";

describe("perfil-format", () => {
  it("counts the antigüedad in years and months", () => {
    expect(antiguedadLabel("2025-04-01", "2026-12-06")).toBe("1 año 8 meses");
    expect(antiguedadLabel("2026-09-10", "2026-12-06")).toBe("2 meses");
    expect(antiguedadLabel("2025-12-06", "2026-12-06")).toBe("1 año");
    expect(antiguedadLabel("2026-12-01", "2026-12-06")).toBe("Menos de un mes");
    expect(antiguedadLabel("2027-01-01", "2026-12-06")).toBe("—");
    expect(antiguedadLabel(null, "2026-12-06")).toBe("—");
  });

  it("formats dates with the year", () => {
    expect(formatProfileDate("2026-12-12")).toBe("12 dic 2026");
    expect(formatProfileDate(null)).toBe("—");
  });

  it("formats the birthday without a year", () => {
    expect(formatBirthday("03-14")).toBe("14 de marzo");
    expect(formatBirthday("02-29")).toBe("29 de febrero");
    expect(formatBirthday("13-01")).toBeNull();
    expect(formatBirthday(null)).toBeNull();
  });

  it("formats the next absence range", () => {
    expect(formatAbsenceRange("2027-02-17", "2027-02-21")).toBe("17 – 21 feb 2027");
    expect(formatAbsenceRange("2027-02-17", "2027-03-03")).toBe("17 feb – 3 mar 2027");
    expect(formatAbsenceRange("2026-12-28", "2027-01-04")).toBe("28 dic 2026 – 4 ene 2027");
    expect(formatAbsenceRange("2027-02-17", "2027-02-17")).toBe("17 feb 2027");
  });

  it("labels days and the available share", () => {
    expect(daysLabel(1)).toBe("1 día");
    expect(daysLabel(8)).toBe("8 días");
    expect(daysLabel(7.5)).toBe("7.5 días");
    expect(availablePercent(8, 16)).toBe(50);
    expect(availablePercent(0, 0)).toBe(0);
    expect(availablePercent(20, 16)).toBe(100);
  });

  it("builds the emergency contact line", () => {
    expect(emergencyContactLine({ name: "Mariana López", relation: "Pareja", phone: "+52 55 2890 7712" })).toEqual({
      who: "Mariana López (Pareja)",
      phone: "+52 55 2890 7712",
    });
    expect(emergencyContactLine({ name: null, relation: null, phone: null })).toBeNull();
    expect(emergencyContactLine(null)).toBeNull();
  });

  it("takes two initials", () => {
    expect(profileInitials("Alejandro Torres")).toBe("AT");
    expect(profileInitials("Paul")).toBe("PA");
    expect(profileInitials("  ")).toBe("?");
  });
});
