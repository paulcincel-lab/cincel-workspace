/**
 * Actions of `prospects-actions.ts` and whether they are implemented (stubs
 * answer `NOT_IMPLEMENTED` while a flag is false). Each owning issue flips
 * its entries. Client-safe.
 */
export const IMPLEMENTED = {
  createProspectAction: true,
  updateProspectAction: true,
  deleteProspectAction: true,
  restoreProspectAction: true,
  promoteProspectAction: true,
} as const;
