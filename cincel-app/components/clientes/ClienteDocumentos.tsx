import { FileText } from "lucide-react";

import { Badge } from "@/components/ui/shadcn/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { DocumentoActions } from "@/components/clientes/ClienteDocumentoActions";
import { filesCountLabel, formatFichaDate } from "@/lib/clientes-v2/ficha-format";
import type { ClienteDocumento } from "@/lib/types/clientes-v2";

/**
 * Documentos del cliente (#1275, D8): the read-only list of the files in the
 * client's projects' "02 Cliente" folders, newest first. The Resumen shows a
 * few (`limit`, with `total` for the count), the Documentos tab all of them.
 * Files open in Drive; nothing is uploaded here.
 */
export type ClienteDocumentosProps = {
  /** Null when the Drive listing is not available. */
  documents: ClienteDocumento[] | null;
  /** Shows only the newest N (the Resumen card); the count stays the full one. */
  limit?: number;
};

export function ClienteDocumentos({ documents, limit }: ClienteDocumentosProps) {
  const shown = documents && limit !== undefined ? documents.slice(0, limit) : documents;
  const count = documents?.length ?? 0;
  return (
    <Card data-slot="cliente-documentos">
      <CardHeader>
        <CardTitle>
          <h2>Documentos del cliente</h2>
        </CardTitle>
        {documents ? (
          <CardAction>
            <Badge variant="outline">{filesCountLabel(count)}</Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {shown === null ? (
          <p className="text-sm text-muted-foreground">Los documentos no están disponibles por ahora. Vuelve a intentarlo más tarde.</p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground">Todavía no hay documentos en las carpetas de cliente de sus proyectos.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((doc) => (
              <li key={`${doc.projectId}-${doc.driveFileId}`} className="group/row flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  {doc.webViewLink ? (
                    <a
                      href={doc.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {doc.name}
                      <span className="sr-only"> (se abre en una pestaña nueva)</span>
                    </a>
                  ) : (
                    <span className="block truncate text-sm font-medium">{doc.name}</span>
                  )}
                  <span className="block truncate text-xs text-muted-foreground">{doc.projectName}</span>
                </div>
                <time dateTime={doc.modifiedAt} className="shrink-0 text-xs text-muted-foreground tabular-nums">
                  {formatFichaDate(doc.modifiedAt)}
                </time>
                <DocumentoActions doc={doc} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
