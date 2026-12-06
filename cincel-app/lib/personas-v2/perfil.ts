import type { ContractType, PersonaPerfil, PersonaPrivateData, PersonaVacaciones } from "@/lib/types/talentos-v2";
import { CONTRACT_TYPES } from "@/lib/types/talentos-v2";

/** Pure pieces of `loadPersonaPerfil` (#1281): privacy (D13), the birthday without year, the vacaciones card and the next absence. */

const clean = (value: string | null | undefined): string | null => {
  const text = value?.trim();
  return text ? text : null;
};

/** `YYYY-MM-DD` to `MM-DD`; the year never leaves the server. */
export function birthdayDayMonth(birthDate: string | null | undefined): string | null {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(birthDate ?? "");
  return match ? `${match[1]}-${match[2]}` : null;
}

export function asContractType(value: string | null | undefined): ContractType | null {
  return CONTRACT_TYPES.find((type) => type === value) ?? null;
}

/** D13: address and emergency contact only for `canManagePeople` and the person. */
export function canSeePersonalData(input: { canManagePeople: boolean; isSelf: boolean }): boolean {
  return input.canManagePeople || input.isSelf;
}

export function buildPrivateData(
  profile: {
    address: string | null;
    emergencyContactName: string | null;
    emergencyContactRelation: string | null;
    emergencyContactPhone: string | null;
  } | null,
  visible: boolean,
): PersonaPrivateData | null {
  if (!visible) return null;
  const name = clean(profile?.emergencyContactName);
  const relation = clean(profile?.emergencyContactRelation);
  const phone = clean(profile?.emergencyContactPhone);
  return {
    address: clean(profile?.address),
    emergencyContact: name || relation || phone ? { name, relation, phone } : null,
  };
}

export function buildCan(input: { canManagePeople: boolean; isSelf: boolean }): PersonaPerfil["can"] {
  const own = input.canManagePeople || input.isSelf;
  return {
    edit: input.canManagePeople,
    changePhoto: own,
    manageSkills: own,
    manageReviews: input.canManagePeople,
    manageBenefits: input.canManagePeople,
  };
}

/** The first approved absence that has not ended by `today` (an absence in progress counts), with its working days. */
export function nextAbsence(
  rows: { from: string; to: string }[],
  today: string,
  daysOf: (range: { from: string; to: string }) => number,
): PersonaVacaciones["next"] {
  const upcoming = rows.filter((row) => row.to >= today).sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const first = upcoming[0];
  if (!first) return null;
  return { startOn: first.from, endOn: first.to, days: daysOf(first) };
}

/** Total = what the person has in the period: available, taken and pending. */
export function buildVacaciones(input: {
  today: string;
  balance: { available: number; taken: number; pending: number };
  next: PersonaVacaciones["next"];
}): PersonaVacaciones {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const { available, taken, pending } = input.balance;
  return {
    periodLabel: input.today.slice(0, 4),
    totalDays: round2(available + taken + pending),
    usedDays: round2(taken),
    availableDays: round2(available),
    next: input.next,
  };
}
