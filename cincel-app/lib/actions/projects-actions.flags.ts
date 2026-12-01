/**
 * Redesign actions of `projects-actions.ts` and whether they are implemented
 * (redesign BE §9.10, §15). The file's existing actions predate the flags and
 * are not listed. Client-safe.
 */
export const IMPLEMENTED = {
  fetchProjectsPortfolioAction: true,
  // Proyectos v2 (#1197): stubs until their owning issues land.
  setProjectStatusAction: false,
  setProjectCoverAction: false,
  updateProjectInfoAction: false,
  createProjectV2Action: false,
} as const;
