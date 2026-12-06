/**
 * Navigation model of the new shell (redesign FE §3.1, §4.1, §21.1). Items
 * come from the registry `lib/shell/nav-items/*`; an item hides while its
 * `IMPLEMENTED` flag is false or its read action reports disabled / empty.
 *
 * Server-side: the registry files load server actions. Client components use
 * the pure helpers in `lib/ui/nav-client.ts` (icons, active item).
 */
import type { LucideIcon } from "lucide-react";

import { NAV_ITEM_SOURCES } from "@/lib/shell/nav-items";
import { listEtapas, etapaColorVar } from "@/lib/etapas/compat";
import { NAV_ETAPAS_KEY, NAV_LOCKED_KEY, etapaVisibilityKey } from "@/lib/shell/nav-visibility";

export type NavItemKey =
  | "inicio"
  | "mi-espacio"
  | "tareas"
  | "calendario"
  | "proyectos"
  | "clientes"
  | "personas"
  | "biblioteca"
  | "asistente"
  | "mejoras"
  | "ajustes";

export type NavItem = { key: NavItemKey; label: string; href: string; icon: LucideIcon; badge?: number };

export type NavModel = {
  items: NavItem[];
  etapas: { key: string; name: string; colorVar: string; href: string }[];
  footer: NavItem[];
  /** Keys hidden from Ajustes › Menú (search, jornada and the submenus are read from here). */
  hidden?: string[];
};

/** The session fields the nav model is built from (FE `AppShellProps["session"]`). */
export type NavSession = { staffId: string; name: string; role: string; isAdmin: boolean; photoUrl: string | null };

/**
 * One registry entry (`lib/shell/nav-items/<domain>.ts`). `resolve` returns
 * the item (with its badge) or null while it must stay hidden.
 */
export type NavItemSource = {
  key: NavItemKey;
  section: "items" | "footer";
  order: number;
  /** Organización entries: never resolved for a viewer who is not an administrator. */
  adminOnly?: boolean;
  resolve(session: NavSession): Promise<NavItem | null>;
};

/** Color of an etapa whose key has no chart slot. */
export const NEUTRAL_ETAPA_COLOR = "var(--muted-foreground)";

/** The nav item whose page the Etapas links open; the Etapas list follows its visibility. */
const ETAPAS_TARGET: NavItemKey = "tareas";

async function resolveSource(source: NavItemSource, session: NavSession): Promise<NavItem | null> {
  if (source.adminOnly && !session.isAdmin) return null;
  try {
    const item = await source.resolve(session);
    if (!item) return null;
    const badge =
      typeof item.badge === "number" && Number.isFinite(item.badge) && item.badge > 0 ? Math.floor(item.badge) : undefined;
    return { ...item, key: source.key, badge };
  } catch {
    // A failing read hides its entry instead of breaking every page.
    return null;
  }
}

function colorVarOf(key: string, sortOrder: number, colorSlot?: number | null): string {
  // The color an admin chose in Ajustes › Etapas y fases wins over the key / sortOrder rule.
  if (typeof colorSlot === "number" && colorSlot >= 1 && colorSlot <= 5) return `var(--chart-${colorSlot})`;
  try {
    return etapaColorVar(key, sortOrder) || NEUTRAL_ETAPA_COLOR;
  } catch {
    return NEUTRAL_ETAPA_COLOR;
  }
}

async function loadEtapas(): Promise<NavModel["etapas"]> {
  try {
    const rows = await listEtapas();
    return [...rows]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((row) => ({
        key: row.key,
        name: row.name,
        colorVar: colorVarOf(row.key, row.sortOrder, row.colorSlot),
        href: `/tareas?etapa=${encodeURIComponent(row.key)}`,
      }));
  } catch {
    return [];
  }
}

/**
 * Collects every nav item source plus the Etapas list (from `listEtapas`).
 * Items are ordered by `order` within their section; a source that resolves
 * null or fails is left out; admin-only sources are skipped for non-admins;
 * the Etapas list is shown only while the Tareas item it links into is.
 */
export async function buildNavModel(
  session: NavSession,
  sources: readonly NavItemSource[] = NAV_ITEM_SOURCES,
  hiddenKeys: readonly string[] = [],
): Promise<NavModel> {
  // Ajustes never hides for an administrator, so they can always reach Ajustes › Menú.
  const hidden = hiddenKeys.filter((key) => !(session.isAdmin && key === NAV_LOCKED_KEY));
  // A hidden entry is dropped before it resolves, so its badge and count reads never run.
  const sorted = [...sources].filter((source) => !hidden.includes(source.key)).sort((a, b) => a.order - b.order);
  const resolved = await Promise.all(
    sorted.map(async (source) => ({ source, item: await resolveSource(source, session) })),
  );

  const items: NavItem[] = [];
  const footer: NavItem[] = [];
  const seen = new Set<NavItemKey>();
  for (const { source, item } of resolved) {
    if (!item || seen.has(item.key)) continue;
    seen.add(item.key);
    (source.section === "footer" ? footer : items).push(item);
  }

  const showEtapas = seen.has(ETAPAS_TARGET) && !hidden.includes(NAV_ETAPAS_KEY);
  const etapas = showEtapas
    ? (await loadEtapas()).filter((etapa) => !hidden.includes(etapaVisibilityKey(etapa.key)))
    : [];
  return { items, etapas, footer, hidden: hidden.length > 0 ? [...hidden] : undefined };
}
