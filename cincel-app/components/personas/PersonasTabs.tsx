"use client";

import Link from "next/link";

import { canViewTeamHours } from "@/lib/auth/permissions";
import { CLIENTES_V2_ENABLED } from "@/lib/clientes-v2/flags";
import { selectCurrentUser, useSessionStore } from "@/lib/stores/session-store";
import { useStyle } from "@/components/shell/StyleProvider";
import { Badge } from "@/components/ui/shadcn/badge";
import { buttonVariants } from "@/components/ui/shadcn/button";
import { personasTabHref, type PersonasTab } from "@/lib/personas/team";

export type { PersonasTab } from "@/lib/personas/team";

/** The Ubicaciones tab (#1193) is not a contacts tab: it has no count and shows for `canViewTeamHours` viewers only. */
export type PersonasTabKey = PersonasTab | "ubicaciones";

export type PersonasTabsProps = {
  active: PersonasTabKey;
  /** `personas.counts()`; undefined while it loads (the badges wait). */
  counts: Record<PersonasTab, number> | undefined;
};

const TABS: { key: PersonasTab; label: string }[] = [
  { key: "equipo", label: "Equipo" },
  { key: "clientes", label: "Clientes" },
  { key: "contratistas", label: "Contratistas" },
  { key: "proveedores", label: "Proveedores" },
];

/**
 * Personas tabs as links with counts (redesign FE §3.6, §4.7; §16: tabs that
 * navigate are links with `aria-current="page"`). The style is the saved
 * preference, so every tab renders with it; a `?estilo=` override is carried
 * in the hrefs so switching tabs keeps it too. The links are client
 * navigations: a tab whose page data is cached (30 s) renders without a new
 * page-data call.
 */
export function PersonasTabs({ active, counts }: PersonasTabsProps) {
  const { style, isOverridden } = useStyle();
  const estilo = isOverridden ? style : null;
  // The signed-in person's access decides the tab; the page and its loaders re-check it on the server.
  const showUbicaciones = canViewTeamHours(useSessionStore(selectCurrentUser));
  return (
    <nav aria-label="Secciones de Personas" className="flex flex-wrap gap-1 border-b border-border pb-2">
      {TABS.filter((tab) => !(CLIENTES_V2_ENABLED && tab.key === "clientes")).map((tab) => {
        const current = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={personasTabHref(tab.key, estilo)}
            aria-current={current ? "page" : undefined}
            className={buttonVariants({ variant: current ? "secondary" : "ghost", size: "sm" })}
          >
            {tab.label}
            {counts ? <Badge variant="outline">{counts[tab.key]}</Badge> : null}
          </Link>
        );
      })}
      {showUbicaciones ? (
        <Link
          href={estilo ? `/personas/ubicaciones?estilo=${estilo}` : "/personas/ubicaciones"}
          aria-current={active === "ubicaciones" ? "page" : undefined}
          className={buttonVariants({ variant: active === "ubicaciones" ? "secondary" : "ghost", size: "sm" })}
        >
          Ubicaciones
        </Link>
      ) : null}
    </nav>
  );
}
