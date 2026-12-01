"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { BellIcon, CalendarIcon, ExternalLinkIcon, HardDriveIcon, LayoutGridIcon, MailIcon, SearchIcon } from "lucide-react";

import { Button } from "@/components/ui/shadcn/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/shadcn/dropdown-menu";
import { Input } from "@/components/ui/shadcn/input";
import { markNotificationsReadAction } from "@/lib/actions/notifications-actions";
import { IMPLEMENTED as NOTIFICATIONS_IMPLEMENTED } from "@/lib/actions/notifications-actions.flags";
import { relativeWhen } from "@/lib/proyectos/project-summary";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { markCachedNotificationsRead } from "@/lib/query/options/mi-espacio";
import { shellBadgesOptions, topBarNotificationsOptions, type TopBarNotifications } from "@/lib/query/options/shell";
import { useGeneralSettings } from "@/lib/settings/use-general-settings";
import { useShellUi } from "@/lib/stores/shell-ui-store";
import type { NotificationItem } from "@/lib/types/redesign";

import type { AppShellProps } from "./AppShell";
import { AvatarMenu, avatarMenuLinks } from "./AvatarMenu";

/**
 * Desktop top bar of 64 px (Proyectos v2, P9; #1205), mounted in
 * `AppShellClient` on 768 px and up behind `TOPBAR_ENABLED`: search field
 * (opens `CommandPalette` with the typed text), notifications bell, apps menu
 * and account menu. `MobileTopBar` keeps the small screens.
 */
export type TopBarProps = {
  session: AppShellProps["session"];
  /** Placeholder of the search field, per page. */
  searchPlaceholder?: string;
};

export const TOPBAR_SEARCH_PLACEHOLDER = "Buscar proyectos, tareas, documentos…";

/** Google apps of the apps menu, after the company links. */
export const TOPBAR_GOOGLE_APPS = [
  { key: "drive", label: "Google Drive", href: "https://drive.google.com", Icon: HardDriveIcon },
  { key: "calendar", label: "Google Calendar", href: "https://calendar.google.com", Icon: CalendarIcon },
  { key: "gmail", label: "Gmail", href: "https://mail.google.com", Icon: MailIcon },
] as const;

const NOTIFICATIONS_ENABLED: boolean = NOTIFICATIONS_IMPLEMENTED.fetchNotificationsAction;
const CAN_MARK_READ: boolean = NOTIFICATIONS_IMPLEMENTED.markNotificationsReadAction;

/** Marks `ids` (or all) read in the cached latest list; the count comes from the server. */
export function patchLatestRead(qc: QueryClient, ids: readonly string[] | "all", unreadCount: number): void {
  const readAt = new Date().toISOString();
  qc.setQueryData<TopBarNotifications>(qk.me.notificationsLatest(), (old) =>
    old
      ? {
          unreadCount: Math.max(0, unreadCount),
          items: old.items.map((item) =>
            item.readAt === null && (ids === "all" || ids.includes(item.id)) ? { ...item, readAt } : item,
          ),
        }
      : old,
  );
}

export function TopBar({ session, searchPlaceholder = TOPBAR_SEARCH_PLACEHOLDER }: TopBarProps) {
  return (
    <header
      data-slot="top-bar"
      className="sticky top-0 z-30 hidden h-16 shrink-0 items-center gap-3 border-b border-subtle bg-background px-7 text-foreground md:flex"
    >
      <TopBarSearch placeholder={searchPlaceholder} />
      <div className="ml-auto flex items-center gap-1">
        {NOTIFICATIONS_ENABLED ? <TopBarNotificationsMenu /> : null}
        <TopBarAppsMenu />
        <AvatarMenu session={session} side="bottom" />
      </div>
    </header>
  );
}

/** A pill that opens the palette on click, Enter or the first typed letter, carrying what was typed. */
function TopBarSearch({ placeholder }: { placeholder: string }) {
  const openSearchWith = useShellUi((s) => s.openSearchWith);
  return (
    <div className="relative w-full max-w-md" data-slot="top-bar-search">
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label="Buscar"
        placeholder={placeholder}
        autoComplete="off"
        className="rounded-full pl-9"
        onClick={(event) => openSearchWith(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            openSearchWith(event.currentTarget.value);
          }
        }}
        onChange={(event) => {
          // The palette owns the text from here: the field goes back to its placeholder.
          openSearchWith(event.target.value);
          event.target.value = "";
        }}
      />
    </div>
  );
}

function TopBarNotificationsMenu() {
  const [open, setOpen] = useState(false);
  const { data: badges } = useQuery(shellBadgesOptions());
  const unread = badges?.bandeja.unreadCount ?? 0;
  const latest = useQuery({ ...topBarNotificationsOptions(), enabled: open });
  const markRead = useActionMutation<string[] | "all", { unreadCount: number }>(markNotificationsReadAction, {
    setData: (qc, { unreadCount }, ids) => {
      markCachedNotificationsRead(qc, ids, unreadCount);
      patchLatestRead(qc, ids, unreadCount);
    },
    invalidate: [qk.me.notificationsSummary()],
  });

  const items = latest.data?.items ?? [];
  const label = unread > 0 ? `Notificaciones, ${unread} sin leer` : "Notificaciones";

  function openItem(item: NotificationItem) {
    if (item.readAt === null && CAN_MARK_READ) markRead.mutate([item.id]);
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={label} className="relative" />}>
        <BellIcon aria-hidden="true" />
        {unread > 0 ? (
          <span
            data-slot="top-bar-unread-dot"
            aria-hidden="true"
            className="absolute top-2 right-2 size-2 rounded-full bg-primary"
          />
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Notificaciones</DropdownMenuLabel>
          {latest.isPending ? (
            <p role="status" className="px-2 py-3 text-sm text-muted-foreground">
              Cargando…
            </p>
          ) : latest.isError ? (
            <p role="alert" className="px-2 py-3 text-sm text-destructive">
              No pudimos cargar tus notificaciones.
            </p>
          ) : items.length === 0 ? (
            <p className="px-2 py-3 text-sm text-muted-foreground">No tienes notificaciones.</p>
          ) : (
            items.map((item) => (
              <DropdownMenuItem
                key={item.id}
                data-unread={item.readAt === null ? "true" : "false"}
                className="items-start"
                onClick={() => openItem(item)}
                {...(item.url ? { render: <Link href={item.url} /> } : {})}
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={item.readAt === null ? "truncate text-sm font-medium" : "truncate text-sm"}>
                    {item.title}
                  </span>
                  {item.body ? <span className="truncate text-xs text-muted-foreground">{item.body}</span> : null}
                  <span className="text-xs text-muted-foreground">{relativeWhen(item.createdAt, new Date())}</span>
                </span>
                {item.readAt === null ? (
                  <span aria-label="Sin leer" className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                ) : null}
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {CAN_MARK_READ && unread > 0 ? (
            <DropdownMenuItem disabled={markRead.isPending} onClick={() => markRead.mutate("all")}>
              Marcar todo como leído
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem render={<Link href="/mi-espacio" />}>Ver todo</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TopBarAppsMenu() {
  const { company } = useGeneralSettings();
  const links = avatarMenuLinks(company as Parameters<typeof avatarMenuLinks>[0]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Aplicaciones" />}>
        <LayoutGridIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {links.length > 0 ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel>Empresa</DropdownMenuLabel>
              {links.map((link) => (
                <DropdownMenuItem
                  key={link.key}
                  render={
                    <a
                      href={link.href}
                      {...(link.key !== "email" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    />
                  }
                >
                  <ExternalLinkIcon aria-hidden="true" />
                  {link.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuGroup>
          <DropdownMenuLabel>Google</DropdownMenuLabel>
          {TOPBAR_GOOGLE_APPS.map(({ key, label, href, Icon }) => (
            <DropdownMenuItem key={key} render={<a href={href} target="_blank" rel="noopener noreferrer" />}>
              <Icon aria-hidden="true" />
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
