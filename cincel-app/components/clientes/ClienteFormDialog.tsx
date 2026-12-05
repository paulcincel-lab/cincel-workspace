import type { ClienteDraft } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1273): Nuevo cliente and Editar cliente (razón social, giro, contacts). Renders nothing for now.
 */
export type ClienteFormDialogProps = {
  /** The client being edited; null for a new one. */
  clientId: string | null;
  initial?: Partial<ClienteDraft>;
  /** Existing giro values, as suggestions. */
  giros: string[];
};

export function ClienteFormDialog(props: ClienteFormDialogProps) {
  void props;
  return null;
}
