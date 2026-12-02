import { describe, expect, it } from "vitest";

import { formatDueDate, isTaskLate } from "./due-date";

describe("formatDueDate", () => {
  it("formats a calendar day in es-MX, lowercase", () => {
    expect(formatDueDate("2026-07-22")).toBe("22 jul");
  });

  it("shows a dash without a date and keeps an unparsable value", () => {
    expect(formatDueDate(null)).toBe("—");
    expect(formatDueDate("pronto")).toBe("pronto");
  });
});

describe("isTaskLate", () => {
  it("is late when the date passed and the task is open", () => {
    expect(isTaskLate({ commitmentDate: "2026-07-01", status: "pendiente", customStatus: null }, "2026-07-22")).toBe(true);
  });

  it("is not late today, without a date or when completed", () => {
    expect(isTaskLate({ commitmentDate: "2026-07-22", status: "pendiente", customStatus: null }, "2026-07-22")).toBe(false);
    expect(isTaskLate({ commitmentDate: null, status: "pendiente", customStatus: null }, "2026-07-22")).toBe(false);
    expect(isTaskLate({ commitmentDate: "2026-07-01", status: "completado", customStatus: null }, "2026-07-22")).toBe(false);
  });
});
