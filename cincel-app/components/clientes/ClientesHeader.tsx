"use client";

import type { ReactNode } from "react";
import { Archive, ChevronDown, Hourglass, Plus, Users, type LucideIcon } from "lucide-react";

import { ClienteFormDialog } from "@/components/clientes/ClienteFormDialog";
import { RegistroRapidoSheet } from "@/components/clientes/RegistroRapidoSheet";
import { Button } from "@/components/ui/shadcn/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/shadcn/dropdown-menu";
import { PageHeader } from "@/components/widgets/PageHeader";
import { SectionTabs, type SectionTabItem } from "@/components/widgets/SectionTabs";
import { resolveClientsCapabilities, resolveProspectsCapabilities } from "@/lib/auth/permissions";
import { CLIENTES_PAGE_DESCRIPTION, CLIENTES_PAGE_TITLE } from "@/lib/clientes-v2/list-view";
import { clientesSeccionHref } from "@/lib/clientes-v2/url";
import { selectAuthenticatedUser, useSessionStore } from "@/lib/stores/session-store";
import { useClientesUi } from "@/lib/stores/clientes-ui";
import { CLIENTES_SECTION_LABEL, type ClientesCounts, type ClientesSection } from "@/lib/types/clientes-v2";

export const CLIENTES_SECTIONS_TABS_LABEL = "Secciones de clientes";
export const NUEVO_REGISTRO_LABEL = "Nuevo registro";
export const NUEVO_CLIENTE_LABEL = "Nuevo cliente (con proyecto o relación activa)";
export const NUEVO_POTENCIAL_LABEL = "Nuevo potencial (solicitud / cotización / oportunidad)";

const TAB_ICON: Record<ClientesSection, LucideIcon> = {
  activos: Users,
  potenciales: Hourglass,
  archivados: Archive,
};

export type ClientesHeaderProps = {
  section: ClientesSection;
  counts: ClientesCounts;
  /** Existing giro values, as suggestions in the Nuevo / Editar cliente form. */
  giros: string[];
};

/**
 * The top of every `/clientes` section (slide 14): the page header with the
 * "Nuevo registro" menu (Nuevo cliente, Nuevo potencial), the section tabs
 * with their counts, and the two forms the menu opens (the Nuevo / Editar
 * cliente dialog and the Registro rápido sheet, driven by the Clientes UI
 * store). Potenciales is for who can manage prospects.
 */
export function ClientesHeader({ section, counts, giros }: ClientesHeaderProps): ReactNode {
  const user = useSessionStore(selectAuthenticatedUser);
  const canCreateClient = resolveClientsCapabilities(user).canCreateClient;
  const canSeePotenciales = resolveProspectsCapabilities(user).canManageProspects;
  const clienteForm = useClientesUi((s) => s.clienteForm);
  const { openClienteForm, openQuickAdd } = useClientesUi.getState();

  const ids: ClientesSection[] = canSeePotenciales ? ["activos", "potenciales", "archivados"] : ["activos", "archivados"];
  const items: SectionTabItem[] = ids.map((id) => ({
    id,
    label: CLIENTES_SECTION_LABEL[id],
    href: clientesSeccionHref(id),
    icon: TAB_ICON[id],
    count: counts[id],
  }));

  const showMenu = canCreateClient || canSeePotenciales;

  return (
    <>
      <PageHeader
        estilo={false}
        title={CLIENTES_PAGE_TITLE}
        description={CLIENTES_PAGE_DESCRIPTION}
        actions={
          showMenu ? (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button type="button" />}>
                <Plus aria-hidden="true" />
                {NUEVO_REGISTRO_LABEL}
                <ChevronDown aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-max min-w-64">
                {canCreateClient ? (
                  <DropdownMenuItem onClick={() => openClienteForm("nuevo")}>{NUEVO_CLIENTE_LABEL}</DropdownMenuItem>
                ) : null}
                {canSeePotenciales ? (
                  <DropdownMenuItem onClick={() => openQuickAdd()}>{NUEVO_POTENCIAL_LABEL}</DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null
        }
      />
      <SectionTabs items={items} current={section} countStyle="pill" ariaLabel={CLIENTES_SECTIONS_TABS_LABEL} />
      <ClienteFormDialog clientId={clienteForm === "nuevo" ? null : clienteForm} giros={giros} />
      <RegistroRapidoSheet />
    </>
  );
}
