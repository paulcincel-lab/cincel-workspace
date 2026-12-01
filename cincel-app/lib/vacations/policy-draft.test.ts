// @vitest-environment node
import { describe, expect, it } from "vitest";

import { DEFAULT_VACATION_POLICY } from "@/lib/vacations/policy";
import { draftFromPolicy, parsePolicyDraft } from "@/lib/vacations/policy-draft";
import {
  AdjustBalanceSchema,
  HolidayInputSchema,
  SaveVacationPolicyInputSchema,
} from "@/lib/vacations/policy-inputs";

describe("policy draft", () => {
  it("round-trips the default policy", () => {
    const parsed = parsePolicyDraft(draftFromPolicy(DEFAULT_VACATION_POLICY), DEFAULT_VACATION_POLICY);
    expect(parsed).toEqual({ ok: true, value: DEFAULT_VACATION_POLICY });
  });

  it("reads empty second level and area limit as none, and rejects bad numbers", () => {
    const draft = { ...draftFromPolicy(DEFAULT_VACATION_POLICY), secondLevelAboveDays: "10", maxAreaOut: "2", carryMaxDays: "6", carryExpireMonths: "6" };
    const ok = parsePolicyDraft(draft, DEFAULT_VACATION_POLICY);
    expect(ok.ok && ok.value.approval).toMatchObject({ secondLevelAboveDays: 10, maxAreaOut: 2 });
    const bad = parsePolicyDraft({ ...draft, maxAreaOut: "0", minNoticeDays: "x" }, DEFAULT_VACATION_POLICY);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["maxAreaOut", "minNoticeDays"]);
  });
});

describe("action inputs", () => {
  it("accepts the LFT table and rejects gaps", () => {
    expect(SaveVacationPolicyInputSchema.safeParse(DEFAULT_VACATION_POLICY).success).toBe(true);
    const gap = { ...DEFAULT_VACATION_POLICY, seniorityTable: [{ fromYear: 2, toYear: null, days: 12 }] };
    expect(SaveVacationPolicyInputSchema.safeParse(gap).success).toBe(false);
  });

  it("requires a reason and a nonzero amount to adjust a balance", () => {
    const staffId = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
    expect(AdjustBalanceSchema.safeParse({ staffId, days: 2, reason: "Corrección" }).success).toBe(true);
    expect(AdjustBalanceSchema.safeParse({ staffId, days: 0, reason: "Corrección" }).success).toBe(false);
    expect(AdjustBalanceSchema.safeParse({ staffId, days: 1, reason: " " }).success).toBe(false);
  });

  it("rejects a holiday on a day that does not exist", () => {
    expect(HolidayInputSchema.safeParse({ date: "2026-02-30", name: "X" }).success).toBe(false);
    expect(HolidayInputSchema.safeParse({ date: "2026-12-24", name: "Nochebuena" }).success).toBe(true);
  });
});
