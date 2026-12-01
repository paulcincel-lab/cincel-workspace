import type { LucideIcon } from "lucide-react";

/**
 * Proyectos v2 contract stub (#1197; #1199 owns the body): underline tabs
 * with icons and counts, as real links with `aria-current="page"`.
 * `ProjectSectionNav` becomes a thin caller. The stub renders nothing.
 */
export type SectionTabItem = {
  id: string;
  label: string;
  href: string;
  icon?: LucideIcon;
  count?: number;
};

export type SectionTabsProps = {
  items: SectionTabItem[];
  /** The `id` of the current item. */
  current: string;
  /** How the count shows: "(3)" or a pill. */
  countStyle?: "paren" | "pill";
  ariaLabel: string;
  className?: string;
};

export function SectionTabs(props: SectionTabsProps) {
  void props;
  return null;
}
