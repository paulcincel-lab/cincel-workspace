/**
 * Nav item "Clientes" (/clientes), between Proyectos and Personas (Clientes v2, D1).
 * Hidden while `CLIENTES_V2_ENABLED` is off (Clientes stays a tab of Personas) and for viewers without
 * `clients.canViewClients`.
 */
import { Handshake } from "lucide-react";

import { resolveClientsCapabilities } from "@/lib/auth/permissions";
import { requireCapabilityUser } from "@/lib/auth/session";
import { CLIENTES_V2_ENABLED } from "@/lib/clientes-v2/flags";
import type { NavItem, NavItemSource } from "@/lib/ui/nav";

export const CLIENTES_NAV_ITEM: NavItem = { key: "clientes", label: "Clientes", href: "/clientes", icon: Handshake };

export const clientesNavItem: NavItemSource = {
  key: "clientes",
  section: "items",
  order: 45,
  resolve: async () => {
    if (!CLIENTES_V2_ENABLED) return null;
    const user = await requireCapabilityUser().catch(() => null);
    if (!user || !resolveClientsCapabilities(user).canViewClients) return null;
    return CLIENTES_NAV_ITEM;
  },
};
