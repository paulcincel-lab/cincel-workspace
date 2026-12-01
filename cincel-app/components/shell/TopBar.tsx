import type { AppShellProps } from "./AppShell";

/**
 * Proyectos v2 contract stub (#1197; #1205 owns the body): the desktop top
 * bar of 64 px, mounted in `AppShellClient` on 768 px and up behind
 * `TOPBAR_ENABLED`: search field (opens `CommandPalette`), notifications bell,
 * apps menu and account menu. Renders nothing for now; `MobileTopBar` stays.
 */
export type TopBarProps = {
  session: AppShellProps["session"];
  /** Placeholder of the search field, per page. */
  searchPlaceholder?: string;
};

export function TopBar(props: TopBarProps) {
  void props;
  return null;
}
