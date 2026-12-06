import { describe, expect, it } from "vitest";

import {
  asContractType,
  birthdayDayMonth,
  buildCan,
  buildPrivateData,
  buildVacaciones,
  canSeePersonalData,
  nextAbsence,
} from "@/lib/personas-v2/perfil";

describe("persona perfil helpers", () => {
  it("sends the birthday without the year", () => {
    expect(birthdayDayMonth("1990-03-07")).toBe("03-07");
    expect(birthdayDayMonth(null)).toBeNull();
    expect(birthdayDayMonth("nope")).toBeNull();
  });

  it("hides address and emergency contact unless manager or self (D13)", () => {
    const profile = { address: " Calle 1 ", emergencyContactName: "Ana", emergencyContactRelation: "Madre", emergencyContactPhone: null };
    expect(canSeePersonalData({ canManagePeople: false, isSelf: false })).toBe(false);
    expect(canSeePersonalData({ canManagePeople: true, isSelf: false })).toBe(true);
    expect(canSeePersonalData({ canManagePeople: false, isSelf: true })).toBe(true);
    expect(buildPrivateData(profile, false)).toBeNull();
    expect(buildPrivateData(profile, true)).toEqual({
      address: "Calle 1",
      emergencyContact: { name: "Ana", relation: "Madre", phone: null },
    });
    expect(buildPrivateData(null, true)).toEqual({ address: null, emergencyContact: null });
  });

  it("derives what the viewer may do", () => {
    expect(buildCan({ canManagePeople: false, isSelf: false })).toEqual({
      edit: false,
      changePhoto: false,
      manageSkills: false,
      manageReviews: false,
      manageBenefits: false,
    });
    expect(buildCan({ canManagePeople: false, isSelf: true }).manageSkills).toBe(true);
    expect(buildCan({ canManagePeople: true, isSelf: false }).manageBenefits).toBe(true);
  });

  it("parses the contract type", () => {
    expect(asContractType("practicas")).toBe("practicas");
    expect(asContractType("otro")).toBeNull();
  });

  it("builds the vacaciones card and picks the next absence", () => {
    const next = nextAbsence(
      [
        { from: "2026-11-01", to: "2026-11-05" },
        { from: "2027-01-10", to: "2027-01-12" },
        { from: "2026-12-20", to: "2026-12-24" },
      ],
      "2026-12-06",
      () => 3,
    );
    expect(next).toEqual({ startOn: "2026-12-20", endOn: "2026-12-24", days: 3 });
    expect(nextAbsence([], "2026-12-06", () => 0)).toBeNull();
    expect(buildVacaciones({ today: "2026-12-06", balance: { available: 8, taken: 4, pending: 2 }, next })).toEqual({
      periodLabel: "2026",
      totalDays: 14,
      usedDays: 4,
      availableDays: 8,
      next,
    });
  });
});
