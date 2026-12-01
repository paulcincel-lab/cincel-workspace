import { describe, expect, it } from "vitest";

import type { VacationDaysInput } from "@/lib/types/vacations-v2";

import { absenceDates, countVacationDays, workDayWeight } from "./working-days";

const MON_FRI = [1, 2, 3, 4, 5];

function input(over: Partial<VacationDaysInput>): VacationDaysInput {
  return { from: "2026-12-21", to: "2026-12-26", duration: "dia", workDays: MON_FRI, hoursPerDay: 8, holidays: [], ...over };
}

// 2026-12-21 is a Monday.
describe("countVacationDays", () => {
  it("leaves out weekends", () => {
    expect(countVacationDays(input({}))).toBe(5);
    expect(countVacationDays(input({ from: "2026-12-26", to: "2026-12-27" }))).toBe(0);
  });

  it("a request over a holiday counts one day less", () => {
    expect(countVacationDays(input({ holidays: [{ date: "2026-12-25", halfDay: false }] }))).toBe(4);
  });

  it("counts a half day holiday as 0.5", () => {
    const holidays = [
      { date: "2026-12-24", halfDay: true },
      { date: "2026-12-25", halfDay: false },
    ];
    expect(countVacationDays(input({ holidays }))).toBe(3.5);
  });

  it("follows the configured work days", () => {
    expect(countVacationDays(input({ workDays: [1, 2, 3, 4, 5, 6] }))).toBe(6);
  });

  it("is 0 when to < from", () => {
    expect(countVacationDays(input({ from: "2026-12-24", to: "2026-12-21" }))).toBe(0);
  });

  it("a half day is 0.5 on a work day and 0 on a day off", () => {
    expect(countVacationDays(input({ duration: "medio_dia", half: "am", to: "2026-12-21" }))).toBe(0.5);
    expect(countVacationDays(input({ duration: "medio_dia", half: "pm", from: "2026-12-26", to: "2026-12-26" }))).toBe(0);
    expect(
      countVacationDays(input({ duration: "medio_dia", to: "2026-12-21", holidays: [{ date: "2026-12-21", halfDay: false }] })),
    ).toBe(0);
    expect(
      countVacationDays(input({ duration: "medio_dia", to: "2026-12-21", holidays: [{ date: "2026-12-21", halfDay: true }] })),
    ).toBe(0.5);
  });

  it("converts hours with hoursPerDay", () => {
    const base = { duration: "horas" as const, to: "2026-12-21" };
    expect(countVacationDays(input({ ...base, fromTime: "09:00", toTime: "13:00" }))).toBe(0.5);
    expect(countVacationDays(input({ ...base, fromTime: "09:00", toTime: "10:30" }))).toBe(0.19);
    expect(countVacationDays(input({ ...base, fromTime: "09:00:00", toTime: "11:00:00", hoursPerDay: 4 }))).toBe(0.5);
  });

  it("caps hours at one day and ignores bad times", () => {
    const base = { duration: "horas" as const, to: "2026-12-21" };
    expect(countVacationDays(input({ ...base, fromTime: "08:00", toTime: "20:00" }))).toBe(1);
    expect(countVacationDays(input({ ...base, fromTime: "13:00", toTime: "09:00" }))).toBe(0);
    expect(countVacationDays(input({ ...base }))).toBe(0);
    expect(countVacationDays(input({ ...base, fromTime: "09:00", toTime: "13:00", hoursPerDay: 0 }))).toBe(0);
  });

  it("hours on a holiday count nothing", () => {
    expect(
      countVacationDays(
        input({ duration: "horas", to: "2026-12-21", fromTime: "09:00", toTime: "13:00", holidays: [{ date: "2026-12-21", halfDay: false }] }),
      ),
    ).toBe(0);
  });
});

describe("workDayWeight and absenceDates", () => {
  it("weighs work days, holidays and weekends", () => {
    expect(workDayWeight("2026-12-21", MON_FRI, [])).toBe(1);
    expect(workDayWeight("2026-12-26", MON_FRI, [])).toBe(0);
    expect(workDayWeight("2026-12-24", MON_FRI, [{ date: "2026-12-24", halfDay: true }])).toBe(0.5);
    expect(workDayWeight("2026-12-24", MON_FRI, [{ date: "2026-12-24", halfDay: false }])).toBe(0);
  });

  it("lists the dates an absence takes", () => {
    const holidays = [{ date: "2026-12-25", halfDay: false }];
    expect(absenceDates({ from: "2026-12-23", to: "2026-12-28", duration: "dia" }, MON_FRI, holidays)).toEqual([
      "2026-12-23",
      "2026-12-24",
      "2026-12-28",
    ]);
    expect(absenceDates({ from: "2026-12-21", to: "2026-12-21", duration: "medio_dia" }, MON_FRI, holidays)).toEqual(["2026-12-21"]);
    expect(absenceDates({ from: "2026-12-26", to: "2026-12-26", duration: "horas" }, MON_FRI, holidays)).toEqual([]);
  });
});
