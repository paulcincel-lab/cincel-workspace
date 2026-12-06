"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/shadcn/select";
import {
  PROJECT_FLOW_SETTINGS_PAGES,
  type AjustesAdminSegment,
  type AjustesVisibleSegments,
} from "@/lib/auth/ajustes-segments";
import { SOPORTE_ENABLED } from "@/lib/soporte/flags";
import { cn } from "@/lib/utils";

export type AjustesNavKey =
  | "perfil" | "apariencia" | "notificaciones" | "integraciones" | "solicitudes" | "mi-consumo"
  | "general" | "tema" | "menu" | "horario" | "ubicaciones" | "vacaciones" | "etapas" | "flujos" | "puestos" | "prestaciones" | "estatus" | "permisos" | "monday" | "google" | "facturacion" | "eliminados" | "consumo";

export type AjustesNavProps = {
  active: AjustesNavKey;
  isAdmin: boolean;
  /**
   * Per-segment visibility from `resolveAjustesSegments` (the same rules as the
   * segment guards). When given it decides every Organización item; without
   * it `isAdmin` shows all of them (Etapas / Puestos still only when Project
   * Flow's pages exist).
   */
  segments?: AjustesVisibleSegments;
  /**
   * Whether "Mi consumo" is listed (#1190): the result of `canSeeOwnUsage`, resolved
   * on the server like the page guard. Hidden when absent.
   */
  showMiConsumo?: boolean;
};

type PersonalKey = Exclude<AjustesNavKey, AjustesAdminSegment>;

const PERSONAL_ITEMS: ReadonlyArray<{ key: PersonalKey; label: string }> = [
  { key: "perfil", label: "Perfil" },
  { key: "apariencia", label: "Apariencia" },
  { key: "notificaciones", label: "Notificaciones" },
  { key: "integraciones", label: "Gmail, calendario y Cutto" },
  ...(SOPORTE_ENABLED ? [{ key: "solicitudes" as const, label: "Mis solicitudes" }] : []),
  { key: "mi-consumo", label: "Mi consumo" },
];

/** The personal items the viewer sees: "Mi consumo" only when the policy allows it (#1190). */
function visiblePersonalItems(showMiConsumo: boolean) {
  return PERSONAL_ITEMS.filter((item) => item.key !== "mi-consumo" || showMiConsumo);
}

const ORGANIZATION_ITEMS: ReadonlyArray<{ key: AjustesAdminSegment; label: string }> = [
  { key: "general", label: "General" },
  { key: "tema", label: "Tema y estilo" },
  { key: "menu", label: "Menú" },
  { key: "horario", label: "Control de horario" },
  { key: "ubicaciones", label: "Ubicaciones" },
  { key: "vacaciones", label: "Vacaciones" },
  { key: "etapas", label: "Etapas y fases" },
  { key: "flujos", label: "Flujos" },
  { key: "puestos", label: "Puestos" },
  { key: "prestaciones", label: "Prestaciones" },
  { key: "estatus", label: "Estatus" },
  { key: "permisos", label: "Permisos" },
  { key: "monday", label: "Importar de monday" },
  { key: "google", label: "Google" },
  { key: "facturacion", label: "Facturación" },
  { key: "eliminados", label: "Proyectos eliminados" },
  { key: "consumo", label: "Consumo" },
];

const AJUSTES_NAV_KEYS: ReadonlySet<string> = new Set<string>([
  ...PERSONAL_ITEMS.map((item) => item.key),
  ...ORGANIZATION_ITEMS.map((item) => item.key),
]);

/** `/ajustes/<segment>` of a nav key. */
const ajustesHref = (key: AjustesNavKey): string => `/ajustes/${key}`;

/** The `AjustesNav` key of an `/ajustes/<segment>/…` path (Apariencia for `/ajustes`). */
export function ajustesNavKeyFromPath(pathname: string | null | undefined): AjustesNavKey {
  const raw = (pathname ?? "").split("?")[0].split("/").filter(Boolean)[1];
  // Compatibility: `/ajustes/tramos` redirects permanently (next.config.ts) but still reads as the Etapas key.
  const segment = raw === "tramos" ? "etapas" : raw;
  return segment && AJUSTES_NAV_KEYS.has(segment) ? (segment as AjustesNavKey) : "apariencia";
}

function isSegmentVisible(key: AjustesAdminSegment, isAdmin: boolean, segments?: AjustesVisibleSegments): boolean {
  if ((key === "etapas" || key === "puestos") && !PROJECT_FLOW_SETTINGS_PAGES[key]) return false;
  if (key === "flujos" && !PROJECT_FLOW_SETTINGS_PAGES.etapas) return false;
  return segments ? segments[key] === true : isAdmin;
}

function NavItem({ href, label, active }: { href: string; label: string; active: boolean }) {
  return (
    <li>
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center rounded-[10px] px-2.5 py-[7px] text-[13.5px] transition-colors",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active ? "bg-secondary font-medium text-secondary-foreground" : "text-foreground hover:bg-muted",
        )}
      >
        <span className="truncate">{label}</span>
      </Link>
    </li>
  );
}

/** Group label of the nav (Geist Mono 11 px, tracking .08em, uppercase). */
const GROUP_LABEL_CLASS = "px-2.5 pb-1.5 font-mono text-[11px] font-medium tracking-[.08em] text-muted-foreground uppercase";

export const PERSONAL_GROUP_LABEL = "Personal";
export const ADMIN_GROUP_LABEL = "Despacho · Admin";

/**
 * The same sections as a `Select` "Sección" for narrow screens (390 px):
 * one `SelectGroup` per nav group; choosing one opens its page.
 */
function AjustesNavSelect({
  active,
  personal,
  organization,
}: {
  active: AjustesNavKey;
  personal: ReadonlyArray<{ key: PersonalKey; label: string }>;
  organization: ReadonlyArray<{ key: AjustesAdminSegment; label: string }>;
}) {
  const router = useRouter();
  const id = useId();
  const items = Object.fromEntries(
    [...personal, ...organization].map((item) => [item.key, item.label]),
  ) as Record<string, string>;
  return (
    <div data-slot="ajustes-nav-select" className="flex flex-col gap-1.5 md:hidden">
      <label htmlFor={id} className="text-[13px] font-medium text-foreground">
        Sección
      </label>
      <Select
        items={items}
        value={active}
        onValueChange={(value) => {
          if (typeof value === "string" && value !== active) router.push(ajustesHref(value as AjustesNavKey));
        }}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>{PERSONAL_GROUP_LABEL}</SelectLabel>
            {personal.map((item) => (
              <SelectItem key={item.key} value={item.key}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
          {organization.length > 0 ? (
            <SelectGroup>
              <SelectLabel>{ADMIN_GROUP_LABEL}</SelectLabel>
              {organization.map((item) => (
                <SelectItem key={item.key} value={item.key}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          ) : null}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Ajustes sub-navigation (redesign FE §3.8, §4.8; canvas `Ajustes-*`): a
 * 220 px column with the group "Personal" for every staff member and the
 * group "Despacho · Admin", whose items are rendered only when the viewer has
 * the capability of their segment (absent from the DOM otherwise). Below
 * `md` the same items are a `Select` "Sección" above the content.
 */
export function AjustesNav({ active, isAdmin, segments, showMiConsumo = false }: AjustesNavProps) {
  const personal = visiblePersonalItems(showMiConsumo);
  const organization = ORGANIZATION_ITEMS.filter((item) => isSegmentVisible(item.key, isAdmin, segments));
  const id = useId();
  const personalId = `${id}-personal`;
  const organizationId = `${id}-organizacion`;

  return (
    <>
      <AjustesNavSelect active={active} personal={personal} organization={organization} />
      <nav aria-label="Secciones de ajustes" className="hidden md:flex w-[220px] flex-col gap-[18px]">
        <div className="flex flex-col gap-0.5">
          <h2 id={personalId} className={GROUP_LABEL_CLASS}>
            {PERSONAL_GROUP_LABEL}
          </h2>
          <ul aria-labelledby={personalId} className="flex flex-col gap-0.5">
            {personal.map((item) => (
              <NavItem key={item.key} href={ajustesHref(item.key)} label={item.label} active={active === item.key} />
            ))}
          </ul>
        </div>
        {organization.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            <h2 id={organizationId} className={GROUP_LABEL_CLASS}>
              {ADMIN_GROUP_LABEL}
            </h2>
            <ul aria-labelledby={organizationId} className="flex flex-col gap-0.5">
              {organization.map((item) => (
                <NavItem key={item.key} href={ajustesHref(item.key)} label={item.label} active={active === item.key} />
              ))}
            </ul>
          </div>
        ) : null}
      </nav>
    </>
  );
}
