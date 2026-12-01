import { describe, expect, it } from "vitest";

import { vacationLedgerJob } from "./vacation-ledger";

describe("vacation-ledger job", () => {
  it("runs once per local day", () => {
    const tz = "America/Mexico_City";
    expect(vacationLedgerJob.due(new Date("2026-03-15T15:00:00Z"), tz)).toEqual({ run: true, windowKey: "vacation-ledger:2026-03-15" });
    // 02:00 UTC is still the day before in Mexico City.
    expect(vacationLedgerJob.due(new Date("2026-03-16T02:00:00Z"), tz).windowKey).toBe("vacation-ledger:2026-03-15");
  });
});
