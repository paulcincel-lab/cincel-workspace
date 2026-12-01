import { describe, expect, it } from "vitest";

import {
  NO_FILTERS,
  areaConflicts,
  coverageByArea,
  deliveryConflicts,
  filterAbsences,
  filterOptions,
  filterPeople,
  isAbsenceVisible,
  maskAbsenceType,
  monthDates,
  nextStatusAfterDecision,
  shiftMonth,
  type TeamAbsenceEntry,
  type TeamPerson,
} from "./team-time-off";

const WORK_DAYS = [1, 2, 3, 4, 5];
const people: TeamPerson[] = [
  { staffId: "ana", name: "Ana", puesto: "Arquitecta", areas: ["Construcción"] },
  { staffId: "beto", name: "Beto", puesto: "Residente", areas: ["Construcción"] },
  { staffId: "carla", name: "Carla", puesto: "Residente", areas: ["Construcción", "Diseño"] },
  { staffId: "dario", name: "Darío", puesto: "Diseñador", areas: ["Diseño"] },
  { staffId: "eva", name: "Eva", puesto: null, areas: [] },
];

function absence(partial: Partial<TeamAbsenceEntry> & Pick<TeamAbsenceEntry, "staffId" | "from" | "to">): TeamAbsenceEntry {
  return {
    id: `${partial.staffId}:${partial.from}`,
    days: 1,
    duration: "dia",
    half: null,
    status: "aprobada",
    typeId: "t-vac",
    typeName: "Vacaciones",
    ...partial,
  };
}

describe("absence type privacy", () => {
  const row = { staffId: "ana", typeId: "t-vac", typeName: "Vacaciones" };

  it("keeps the type for the requester and for deciders", () => {
    expect(maskAbsenceType({ staffId: "ana", canDecide: false }, row)).toEqual(row);
    expect(maskAbsenceType({ staffId: "zoe", canDecide: true }, row)).toEqual(row);
  });

  it("strips the type for everyone else", () => {
    expect(maskAbsenceType({ staffId: "beto", canDecide: false }, row)).toEqual({ staffId: "ana", typeId: null, typeName: null });
  });

  it("shows pending absences only to deciders and the owner", () => {
    const pending = { staffId: "ana", status: "pendiente" as const };
    expect(isAbsenceVisible({ staffId: "beto", canDecide: false }, pending)).toBe(false);
    expect(isAbsenceVisible({ staffId: "ana", canDecide: false }, pending)).toBe(true);
    expect(isAbsenceVisible({ staffId: "zoe", canDecide: true }, pending)).toBe(true);
    expect(isAbsenceVisible({ staffId: "beto", canDecide: false }, { staffId: "ana", status: "aprobada" })).toBe(true);
  });
});

describe("months", () => {
  it("lists the dates of a month, leap years included", () => {
    expect(monthDates("2026-12")).toHaveLength(31);
    expect(monthDates("2028-02")).toHaveLength(29);
    expect(monthDates("2026-11")[0]).toBe("2026-11-01");
  });

  it("shifts across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
});

describe("coverageByArea", () => {
  const dates = monthDates("2026-12");
  const holidays = [{ date: "2026-12-25", name: "Navidad", halfDay: false }];

  it("reports the worst working day of each área", () => {
    const rows = coverageByArea({
      people,
      absences: [
        absence({ staffId: "ana", from: "2026-12-22", to: "2026-12-24" }),
        absence({ staffId: "beto", from: "2026-12-22", to: "2026-12-22" }),
        absence({ staffId: "dario", from: "2026-12-10", to: "2026-12-10" }),
      ],
      dates,
      workDays: WORK_DAYS,
      holidays,
    });
    expect(rows[0]).toMatchObject({ area: "Construcción", total: 3, out: 2, date: "2026-12-22" });
    expect(rows.map((r) => r.area)).toEqual(["Construcción", "Diseño"]);
  });

  it("ignores pending absences, weekends and holidays", () => {
    const rows = coverageByArea({
      people,
      absences: [
        absence({ staffId: "ana", from: "2026-12-25", to: "2026-12-27" }),
        absence({ staffId: "beto", from: "2026-12-14", to: "2026-12-14", status: "pendiente" }),
      ],
      dates,
      workDays: WORK_DAYS,
      holidays,
    });
    expect(rows).toEqual([]);
  });

  it("puts people without puestos in Sin área", () => {
    const rows = coverageByArea({
      people,
      absences: [absence({ staffId: "eva", from: "2026-12-02", to: "2026-12-02" })],
      dates,
      workDays: WORK_DAYS,
      holidays: [],
    });
    expect(rows).toEqual([expect.objectContaining({ area: "Sin área", total: 1, out: 1 })]);
  });
});

describe("conflicts", () => {
  it("lists teammates of the same área out on a working day of the request", () => {
    const conflicts = areaConflicts({
      request: { staffId: "ana", from: "2026-12-21", to: "2026-12-23" },
      people,
      others: [
        { staffId: "beto", from: "2026-12-22", to: "2026-12-22" },
        { staffId: "carla", from: "2026-12-22", to: "2026-12-30" },
        { staffId: "dario", from: "2026-12-22", to: "2026-12-22" },
      ],
      workDays: WORK_DAYS,
      holidays: [],
      maxAreaOut: 2,
    });
    expect(conflicts).toEqual([
      { kind: "area", area: "Construcción", names: ["Beto", "Carla"], peakOut: 3, total: 3, overLimit: true },
    ]);
  });

  it("does not warn when the overlap is only on a weekend or holiday, or when nobody overlaps", () => {
    const base = { request: { staffId: "ana", from: "2026-12-24", to: "2026-12-27" }, people, workDays: WORK_DAYS, maxAreaOut: null };
    expect(
      areaConflicts({ ...base, others: [{ staffId: "beto", from: "2026-12-25", to: "2026-12-27" }], holidays: [{ date: "2026-12-25", name: "Navidad", halfDay: false }] }),
    ).toEqual([]);
    expect(areaConflicts({ ...base, others: [], holidays: [] })).toEqual([]);
  });

  it("flags a project delivery inside the range only", () => {
    const deliveries = [
      { projectName: "Casa Roble", date: "2026-12-22" },
      { projectName: "Loft Sur", date: "2027-01-05" },
    ];
    expect(deliveryConflicts({ from: "2026-12-21", to: "2026-12-24" }, deliveries)).toEqual([
      { kind: "entrega", projectName: "Casa Roble", date: "2026-12-22" },
    ]);
  });
});

describe("filters", () => {
  it("filters by área and puesto", () => {
    expect(filterPeople(people, { ...NO_FILTERS, area: "Diseño" }).map((p) => p.staffId)).toEqual(["carla", "dario"]);
    expect(filterPeople(people, { ...NO_FILTERS, puesto: "Residente" }).map((p) => p.staffId)).toEqual(["beto", "carla"]);
    expect(filterPeople(people, { ...NO_FILTERS, area: "Construcción", puesto: "Residente" }).map((p) => p.staffId)).toEqual(["beto", "carla"]);
  });

  it("filters by type and never matches a masked absence", () => {
    const rows = [absence({ staffId: "ana", from: "2026-12-01", to: "2026-12-01" }), absence({ staffId: "beto", from: "2026-12-02", to: "2026-12-02", typeId: null, typeName: null })];
    expect(filterAbsences(rows, { ...NO_FILTERS, typeId: "t-vac" }).map((a) => a.staffId)).toEqual(["ana"]);
    expect(filterAbsences(rows, NO_FILTERS)).toHaveLength(2);
  });

  it("builds the select options", () => {
    expect(filterOptions(people)).toEqual({
      areas: ["Construcción", "Diseño", "Sin área"],
      puestos: ["Arquitecta", "Diseñador", "Residente"],
    });
  });
});

describe("nextStatusAfterDecision", () => {
  const base = { days: 5, secondLevelAboveDays: 3 as number | null };

  it("sends a long request to second review on the first approval", () => {
    expect(nextStatusAfterDecision({ ...base, status: "pendiente", decision: "aprobada" })).toBe("en_segunda_revision");
  });

  it("approves a request at or below the threshold, or with a single level", () => {
    expect(nextStatusAfterDecision({ ...base, days: 3, status: "pendiente", decision: "aprobada" })).toBe("aprobada");
    expect(nextStatusAfterDecision({ ...base, secondLevelAboveDays: null, status: "pendiente", decision: "aprobada" })).toBe("aprobada");
  });

  it("approves on the second level and rejects at either level", () => {
    expect(nextStatusAfterDecision({ ...base, status: "en_segunda_revision", decision: "aprobada" })).toBe("aprobada");
    expect(nextStatusAfterDecision({ ...base, status: "pendiente", decision: "rechazada" })).toBe("rechazada");
    expect(nextStatusAfterDecision({ ...base, status: "en_segunda_revision", decision: "rechazada" })).toBe("rechazada");
  });
});
