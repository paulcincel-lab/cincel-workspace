// @vitest-environment node
/**
 * Contracts of #1187, #1190, #1191, #1192 and #1193: the stubs return safe
 * empty defaults (reads) or `NOT_IMPLEMENTED` (writes) and change nothing that
 * runs today; the `app_settings` schemas parse their defaults.
 */
import { describe, expect, it } from "vitest";

import { getMeteringClient } from "@/lib/metering/client";
import {
  DEFAULT_USAGE_VISIBILITY,
  StoredUsageVisibilitySchema,
  UsageLimitInputSchema,
} from "@/lib/metering/schemas";
import { USAGE_FEATURES, usageLimitDedupeKey } from "@/lib/metering/types";
import { canSeeOwnUsage } from "@/lib/metering/visibility";
import * as metering from "@/lib/repositories/metering-repository";
import * as ledgerRepo from "@/lib/repositories/vacation-ledger-repository";
import * as locationRepo from "@/lib/repositories/work-location-repository";
import { DEFAULT_WORK_LOCATION_SETTINGS, StoredWorkLocationSettingsSchema } from "@/lib/time-tracking/work-location-settings";
import {
  changeSegmentLocation,
  closeOpenSegment,
  hoursByLocation,
} from "@/lib/time-tracking/work-location";
import { ledgerBalance, daysForSeniority, dueLedgerEntries } from "@/lib/vacations/ledger";
import {
  DEFAULT_VACATION_POLICY,
  LFT_SENIORITY_TABLE,
  StoredVacationPolicySchema,
} from "@/lib/vacations/policy";
import { countVacationDays } from "@/lib/vacations/working-days";

const NOT_IMPLEMENTED = { ok: false, error: "NOT_IMPLEMENTED" };

describe("Consumo", () => {
  it("the client answers empty without calling a service", async () => {
    const client = getMeteringClient();
    expect(await client.getBillingSummary({ from: "2026-12-01", to: "2026-12-31" })).toMatchObject({ totalMxn: 0, lineItems: [] });
    expect(await client.listInvoices({ limit: 10 })).toEqual({ invoices: [], nextCursor: null });
    expect(await client.getUsage({ from: "2026-12-01", to: "2026-12-31", groupBy: ["day"] })).toEqual([]);
  });

  it("the repository reads are empty and the writes are NOT_IMPLEMENTED", async () => {
    expect(await metering.getLatestBillingSnapshot({ from: "2026-12-01", to: "2026-12-31" })).toBeNull();
    expect(await metering.listUsageDaily({ from: "2026-12-01", to: "2026-12-31" })).toEqual([]);
    expect(await metering.listUsageLimits()).toEqual([]);
    expect(await metering.getUsageVisibilityOverride("s1")).toBe("hereda");
    expect(await metering.upsertUsageDaily([])).toEqual(NOT_IMPLEMENTED);
    expect(await metering.upsertUsageLimit({ staffId: null, monthlyTokens: 1000 })).toEqual(NOT_IMPLEMENTED);
  });

  it("the default policy shows usage to nobody and parses", () => {
    expect(StoredUsageVisibilitySchema.safeParse({ version: 1, data: DEFAULT_USAGE_VISIBILITY }).success).toBe(true);
    expect(canSeeOwnUsage(null, DEFAULT_USAGE_VISIBILITY, "hereda")).toBe(false);
  });

  it("validates limits and builds one dedupe key per threshold and month", () => {
    expect(UsageLimitInputSchema.safeParse({ staffId: null, monthlyTokens: 1_000_000 }).success).toBe(true);
    expect(UsageLimitInputSchema.safeParse({ staffId: null, monthlyTokens: 0 }).success).toBe(false);
    expect(usageLimitDedupeKey(null, "2026-12", 80)).toBe("consumo_limite:workspace:2026-12:80");
    expect(USAGE_FEATURES).toEqual(["asistente", "correo", "resumenes", "importacion"]);
  });
});

describe("Vacaciones", () => {
  it("the default policy is the LFT table and parses", () => {
    expect(StoredVacationPolicySchema.safeParse({ version: 1, data: DEFAULT_VACATION_POLICY }).success).toBe(true);
    expect(LFT_SENIORITY_TABLE.slice(0, 6).map((row) => row.days)).toEqual([12, 14, 16, 18, 20, 22]);
  });

  it("the functions return empty defaults", () => {
    expect(
      countVacationDays({
        from: "2026-12-21",
        to: "2026-12-26",
        duration: "dia",
        workDays: [1, 2, 3, 4, 5],
        hoursPerDay: 8,
        holidays: [],
      }),
    ).toBe(0);
    expect(daysForSeniority(3, DEFAULT_VACATION_POLICY)).toBe(0);
    expect(ledgerBalance({ entries: [], policy: DEFAULT_VACATION_POLICY, startDate: null, today: "2026-12-01" }).available).toBe(0);
    expect(dueLedgerEntries({ entries: [], policy: DEFAULT_VACATION_POLICY, staff: { staffId: "s1", startDate: null }, today: "2026-12-01" })).toEqual([]);
  });

  it("the repository reads are empty and the writes are NOT_IMPLEMENTED", async () => {
    expect(await ledgerRepo.listAbsenceTypes()).toEqual([]);
    expect(await ledgerRepo.listHolidays({ from: "2026-01-01", to: "2026-12-31" })).toEqual([]);
    expect(await ledgerRepo.sumLedgerDays("s1", "2026-12-01")).toBe(0);
    expect(await ledgerRepo.appendLedgerEntries([])).toEqual(NOT_IMPLEMENTED);
  });
});

describe("Horario", () => {
  it("asks for nothing and verifies nothing by default", () => {
    const parsed = StoredWorkLocationSettingsSchema.safeParse({ version: 1, data: DEFAULT_WORK_LOCATION_SETTINGS });
    expect(parsed.success).toBe(true);
    expect(DEFAULT_WORK_LOCATION_SETTINGS.verify.enabled).toBe(false);
  });

  it("the segment functions leave segments unchanged and hours at zero", () => {
    expect(closeOpenSegment([], "2026-12-01T18:00:00Z")).toEqual([]);
    expect(changeSegmentLocation({ segments: [], choice: { kind: "obra" }, now: "2026-12-01T15:00:00Z", source: "sidebar" })).toEqual([]);
    expect(hoursByLocation([], "2026-12-01T18:00:00Z").oficina).toBe(0);
  });

  it("the repository reads are empty and the writes are NOT_IMPLEMENTED", async () => {
    expect(await locationRepo.listSegments(["e1"])).toEqual([]);
    expect(await locationRepo.listWorkSites()).toEqual([]);
    expect(await locationRepo.getStaffWorkDefaults("s1")).toBeNull();
    expect((await locationRepo.loadLocationReport({ from: "2026-12-01", to: "2026-12-31", staffId: null, areaId: null, kind: null })).totalHours).toBe(0);
    expect(await locationRepo.closeOpenSegmentOf("e1", "2026-12-01T18:00:00Z")).toEqual(NOT_IMPLEMENTED);
  });
});
