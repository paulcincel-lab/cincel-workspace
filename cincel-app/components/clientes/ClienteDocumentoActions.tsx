"use client";

import { useRouter } from "next/navigation";

import { RowActionsMenu } from "@/components/widgets/RowActionsMenu";
import type { TableRowAction } from "@/components/widgets/table-rows";
import type { ClienteDocumento } from "@/lib/types/clientes-v2";

/** The `⋯` menu of a document row: open it in Drive, or go to its project. */
export function DocumentoActions({ doc }: { doc: ClienteDocumento }) {
  const router = useRouter();
  const actions: TableRowAction[] = [];
  if (doc.webViewLink) {
    const link = doc.webViewLink;
    actions.push({ id: "open", label: "Abrir en Drive", onSelect: () => window.open(link, "_blank", "noopener,noreferrer") });
  }
  actions.push({ id: "project", label: "Ver proyecto", onSelect: () => router.push(`/proyectos/${doc.projectId}`) });
  return <RowActionsMenu rowLabel={doc.name} actions={actions} />;
}
