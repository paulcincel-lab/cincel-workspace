/**
 * Actions of `clientes-actions.ts` and whether they are implemented (stubs
 * answer `NOT_IMPLEMENTED` while a flag is false). Each owning issue flips
 * its entries. Client-safe.
 */
export const IMPLEMENTED = {
  createClienteAction: true,
  updateClienteAction: true,
  archiveClientAction: true,
  restoreClientAction: true,
  convertPotencialAction: true,
  addClienteNotaAction: true,
  updateClienteNotaAction: true,
  deleteClienteNotaAction: true,
} as const;
