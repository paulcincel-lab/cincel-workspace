/**
 * The editable form of the policy (numbers as typed) and its validation for
 * Ajustes › Vacaciones (#1192). Pure and client-safe.
 */
import type { VacationPolicy } from "@/lib/types/vacations-v2";

export type PolicyDraft = {
  extraDays: string;
  period: VacationPolicy["period"];
  carryMaxDays: string;
  carryExpireMonths: string;
  approver: VacationPolicy["approval"]["approver"];
  /** "" = a single level. */
  secondLevelAboveDays: string;
  minNoticeDays: string;
  /** "" = no limit. */
  maxAreaOut: string;
};

export type PolicyDraftErrors = Partial<Record<keyof PolicyDraft, string>>;

export const POLICY_NUMBER_ERROR = "Escribe un número válido.";

export function draftFromPolicy(policy: VacationPolicy): PolicyDraft {
  return {
    extraDays: String(policy.extraDays),
    period: policy.period,
    carryMaxDays: String(policy.carryOver.maxDays),
    carryExpireMonths: String(policy.carryOver.expireAfterMonths),
    approver: policy.approval.approver,
    secondLevelAboveDays: policy.approval.secondLevelAboveDays === null ? "" : String(policy.approval.secondLevelAboveDays),
    minNoticeDays: String(policy.approval.minNoticeDays),
    maxAreaOut: policy.approval.maxAreaOut === null ? "" : String(policy.approval.maxAreaOut),
  };
}

function num(raw: string, { int, min, max }: { int?: boolean; min: number; max: number }): number | null {
  const text = raw.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  if (int && !Number.isInteger(value)) return null;
  return value >= min && value <= max ? value : null;
}

export type ParsedPolicyDraft =
  | { ok: true; value: VacationPolicy }
  | { ok: false; errors: PolicyDraftErrors };

/** Builds the policy to save: `base` keeps the seniority table, the draft supplies the rest. */
export function parsePolicyDraft(draft: PolicyDraft, base: VacationPolicy): ParsedPolicyDraft {
  const errors: PolicyDraftErrors = {};
  const extraDays = num(draft.extraDays, { min: 0, max: 100 });
  const carryMaxDays = num(draft.carryMaxDays, { min: 0, max: 366 });
  const carryExpireMonths = num(draft.carryExpireMonths, { int: true, min: 0, max: 60 });
  const minNoticeDays = num(draft.minNoticeDays, { int: true, min: 0, max: 365 });
  const second = draft.secondLevelAboveDays.trim() === "" ? null : num(draft.secondLevelAboveDays, { min: 0, max: 366 });
  const area = draft.maxAreaOut.trim() === "" ? null : num(draft.maxAreaOut, { int: true, min: 1, max: 1000 });

  if (extraDays === null) errors.extraDays = POLICY_NUMBER_ERROR;
  if (carryMaxDays === null) errors.carryMaxDays = POLICY_NUMBER_ERROR;
  if (carryExpireMonths === null) errors.carryExpireMonths = "Escribe meses enteros, de 0 a 60.";
  if (minNoticeDays === null) errors.minNoticeDays = "Escribe días enteros.";
  if (draft.secondLevelAboveDays.trim() !== "" && second === null) errors.secondLevelAboveDays = POLICY_NUMBER_ERROR;
  if (draft.maxAreaOut.trim() !== "" && area === null) errors.maxAreaOut = "Escribe un entero de 1 o más.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      seniorityTable: base.seniorityTable,
      extraDays: extraDays as number,
      period: draft.period,
      carryOver: { maxDays: carryMaxDays as number, expireAfterMonths: carryExpireMonths as number },
      approval: {
        approver: draft.approver,
        secondLevelAboveDays: second,
        minNoticeDays: minNoticeDays as number,
        maxAreaOut: area,
      },
    },
  };
}
