import type { LucideIcon } from "lucide-react";

/**
 * Proyectos v2 contract stub (#1197; #1202 owns the body): the `card` variant
 * of shadcn `radio-group` items: icon and label, checked with `primary-tint`,
 * a `primary` border and ring. Native radios. Renders nothing for now.
 */
export type OptionCardProps = {
  value: string;
  label: string;
  icon?: LucideIcon;
  description?: string;
  disabled?: boolean;
  className?: string;
};

export function OptionCard(props: OptionCardProps) {
  void props;
  return null;
}
