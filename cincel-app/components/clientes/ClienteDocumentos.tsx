import type { ClienteDocumento } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1274): Documentos del cliente: the read-only list of the client's project files (D8). Renders nothing for now.
 */
export type ClienteDocumentosProps = {
  /** Null when the Drive listing is not available. */
  documents: ClienteDocumento[] | null;
  limit?: number;
};

export function ClienteDocumentos(props: ClienteDocumentosProps) {
  void props;
  return null;
}
