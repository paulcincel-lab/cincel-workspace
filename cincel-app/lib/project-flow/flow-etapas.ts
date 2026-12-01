/**
 * Pure helpers for "Etapa inicial" of a new project: the etapas a flow has.
 * Shared by the create dialog (#1165) and the create project action (#1216).
 */

/** The etapa ids of a flow's etapas (its `tramos`), in flow order. */
export function flowEtapaIds(flow: { tramos: ReadonlyArray<{ workflowId: string }> } | null | undefined): string[] {
  return flow ? flow.tramos.map((t) => t.workflowId) : [];
}

/** Whether `workflowId` is one of the etapas of the flow (`flowWorkflowIds`). */
export function isEtapaInFlow(flowWorkflowIds: ReadonlyArray<string>, workflowId: string): boolean {
  return flowWorkflowIds.includes(workflowId);
}

/** The etapas the flow has, keeping the catalog order of `etapas`. */
export function etapasOfFlow<T extends { id: string }>(etapas: ReadonlyArray<T>, flowWorkflowIds: ReadonlyArray<string>): T[] {
  const allowed = new Set(flowWorkflowIds);
  return etapas.filter((e) => allowed.has(e.id));
}
