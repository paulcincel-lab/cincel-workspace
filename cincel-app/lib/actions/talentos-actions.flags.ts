/**
 * Actions of `talentos-actions.ts` and whether they are implemented (stubs
 * answer `NOT_IMPLEMENTED` while a flag is false). Each owning issue flips
 * its entries. Client-safe.
 */
export const IMPLEMENTED = {
  updatePersonaLaboralAction: false,
  addPersonaSkillAction: true,
  removePersonaSkillAction: true,
  reorderPersonaSkillsAction: true,
  createBenefitAction: true,
  updateBenefitAction: true,
  setPersonaBenefitsAction: true,
  createPerformanceReviewAction: true,
  updatePerformanceReviewAction: true,
  deletePerformanceReviewAction: true,
} as const;
