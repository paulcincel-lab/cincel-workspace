import type { ReactNode } from "react";

import { NoEstilosProvider } from "@/components/shell/StyleProvider";

/**
 * Every `/proyectos` route (list, Prospectos, project tabs, Nuevo proyecto
 * and their loading states) has one experience and no Estilos: the Estilo
 * switch is not shown and `?estilo=` is ignored. The `(staff)` layout mounts
 * `AppShell` around it.
 */
export default function ProyectosLayout({ children }: { children: ReactNode }) {
  return <NoEstilosProvider>{children}</NoEstilosProvider>;
}
