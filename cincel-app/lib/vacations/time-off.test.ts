// @vitest-environment node
import { describe, expect, it } from "vitest";

import { timeOffFixture, VACACIONES, PERMISO } from "@/components/biblioteca/time-off/time-off.fixtures";
import {
  approverText,
  canCancelTimeOff,
  durationLabel,
  formatDays,
  impactLine,
  seniorityLine,
  yearStrip,
} from "@/lib/vacations/time-off";

describe("formatDays", () => {
  it("says día, medio día and días", () => {
    expect(formatDays(1)).toBe("1 día");
    expect(formatDays(0.5)).toBe("medio día");
    expect(formatDays(2.5)).toBe("2.5 días");
    expect(formatDays(0)).toBe("0 días");
  });
});

describe("seniorityLine", () => {
  it("reads like the card", () => {
    expect(seniorityLine({ seniorityYears: 3, daysPerYear: 16 })).toBe("3 años de antigüedad · 16 días por año");
    expect(seniorityLine({ seniorityYears: 1, daysPerYear: 12 })).toBe("1 año de antigüedad · 12 días por año");
  });
});

describe("impactLine", () => {
  it("says what is left of the balance", () => {
    expect(impactLine({ type: VACACIONES, available: 10, days: 1 })).toBe("Te quedarán 9 días");
    expect(impactLine({ type: VACACIONES, available: 10, days: 9.5 })).toBe("Te quedarán medio día");
  });
  it("warns when it goes over, without blocking", () => {
    expect(impactLine({ type: VACACIONES, available: 2, days: 5 })).toBe(
      "Pasas tu saldo por 3 días. Puedes enviarla; quien la apruebe decide.",
    );
  });
  it("says a type that does not deduct leaves the balance alone", () => {
    expect(impactLine({ type: PERMISO, available: 10, days: 1 })).toBe("No se descuenta de tus vacaciones.");
  });
  it("is empty without a type or days", () => {
    expect(impactLine({ type: null, available: 10, days: 1 })).toBeNull();
    expect(impactLine({ type: VACACIONES, available: 10, days: 0 })).toBeNull();
  });
});

describe("approverText", () => {
  it("names who approves and the second level", () => {
    expect(approverText({ approver: "lider_directo", secondLevelAboveDays: null, minNoticeDays: 0 })).toBe("Tu líder directo.");
    expect(approverText({ approver: "direccion", secondLevelAboveDays: 10, minNoticeDays: 0 })).toBe(
      "Dirección; arriba de 10 días pasa a una segunda revisión.",
    );
    expect(approverText({ approver: "permiso", secondLevelAboveDays: null, minNoticeDays: 0 })).toBe(
      "Quien tenga el permiso de aprobar.",
    );
  });
});

describe("durationLabel", () => {
  it("labels whole days, halves and hours", () => {
    expect(durationLabel({ duration: "dia", half: null, fromTime: null, toTime: null })).toBe("Día completo");
    expect(durationLabel({ duration: "medio_dia", half: "am", fromTime: null, toTime: null })).toBe("Medio día · mañana");
    expect(durationLabel({ duration: "medio_dia", half: "pm", fromTime: null, toTime: null })).toBe("Medio día · tarde");
    expect(durationLabel({ duration: "horas", half: null, fromTime: "09:00", toTime: "11:30" })).toBe("09:00 – 11:30");
  });
});

describe("canCancelTimeOff", () => {
  it("allows open requests and approved ones that have not started", () => {
    expect(canCancelTimeOff({ status: "pendiente", from: "2099-01-01" }, "2099-06-01")).toBe(true);
    expect(canCancelTimeOff({ status: "en_segunda_revision", from: "2099-01-01" }, "2099-06-01")).toBe(true);
    expect(canCancelTimeOff({ status: "aprobada", from: "2099-07-01" }, "2099-06-01")).toBe(true);
    expect(canCancelTimeOff({ status: "aprobada", from: "2099-06-01" }, "2099-06-01")).toBe(false);
    expect(canCancelTimeOff({ status: "rechazada", from: "2099-07-01" }, "2099-06-01")).toBe(false);
    expect(canCancelTimeOff({ status: "cancelada", from: "2099-07-01" }, "2099-06-01")).toBe(false);
  });
});

describe("yearStrip", () => {
  const fixture = timeOffFixture();
  const strip = yearStrip({ year: 2099, requests: fixture.requests, holidays: fixture.holidays, workDays: fixture.workDays });
  const cell = (date: string) => strip.flatMap((m) => m.cells).find((c) => c.date === date);

  it("has twelve months of the right length", () => {
    expect(strip).toHaveLength(12);
    expect(strip[1]?.cells).toHaveLength(28);
    expect(strip[11]?.cells).toHaveLength(31);
  });
  it("marks approved days, open requests, holidays and days off", () => {
    expect(cell("2099-07-06")?.kind).toBe("aprobado");
    expect(cell("2099-12-14")?.kind).toBe("pendiente");
    expect(cell("2099-12-16")).toMatchObject({ kind: "festivo", label: "Día festivo" });
    // 2099-12-12 is a Saturday.
    expect(cell("2099-12-12")?.kind).toBe("descanso");
    expect(cell("2099-12-10")?.kind).toBe("libre");
  });
  it("ignores cancelled and rejected requests", () => {
    const only = yearStrip({
      year: 2099,
      requests: [{ from: "2099-03-02", to: "2099-03-03", duration: "dia", status: "cancelada", typeName: "Vacaciones" }],
      holidays: [],
      workDays: [1, 2, 3, 4, 5],
    });
    expect(only[2]?.cells.some((c) => c.kind === "aprobado" || c.kind === "pendiente")).toBe(false);
  });
});
