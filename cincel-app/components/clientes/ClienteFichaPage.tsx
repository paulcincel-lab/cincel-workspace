
/**
 * Clientes/Talentos v2 contract stub (#1275): the client page /clientes/[id]: breadcrumb, header and the tabs Resumen, Proyectos, Documentos, Contactos and Notas. Renders nothing for now.
 */
export type ClienteFichaPageProps = {
  clientId: string;
  /** The tab from `?tab=`. */
  tab: "resumen" | "proyectos" | "documentos" | "contactos" | "notas";
  className?: string;
};

export function ClienteFichaPage(props: ClienteFichaPageProps) {
  void props;
  return null;
}
