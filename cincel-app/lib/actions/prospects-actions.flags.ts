/**
 * Actions of `prospects-actions.ts` and whether they are implemented (stubs
 * answer `NOT_IMPLEMENTED` while a flag is false). Each owning issue flips
 * its entries. Client-safe.
 */
export const IMPLEMENTED = {
  createProspectAction: false,
  updateProspectAction: false,
  deleteProspectAction: false,
  restoreProspectAction: false,
  promoteProspectAction: false,
} as const;
