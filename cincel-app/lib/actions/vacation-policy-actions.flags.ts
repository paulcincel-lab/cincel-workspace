/** Which actions of `vacation-policy-actions.ts` are implemented (#1192). Client-safe. */
export const IMPLEMENTED = {
  fetchHolidaysAction: true,
  saveVacationPolicyAction: true,
  createAbsenceTypeAction: true,
  updateAbsenceTypeAction: true,
  seedLftHolidaysAction: true,
  addHolidayAction: true,
  importHolidaysAction: true,
  deleteHolidayAction: true,
  adjustVacationBalanceAction: true,
} as const;
