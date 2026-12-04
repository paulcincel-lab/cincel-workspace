"use client";

import type { LucideIcon } from "lucide-react";

import { RadioGroupItem } from "@/components/ui/shadcn/radio-group";
import { cn } from "@/lib/utils";

/**
 * The `card` variant of shadcn `radio-group` items: icon and label, checked with `primary-tint`, a `primary`
 * border and ring. Native radios, so arrow keys and forms work. Render inside a `RadioGroup`.
 */
export type OptionCardProps = {
  value: string;
  label: string;
  icon?: LucideIcon;
  description?: string;
  disabled?: boolean;
  className?: string;
};

export function OptionCard({ value, label, icon: Icon, description, disabled, className }: OptionCardProps) {
  return (
    <RadioGroupItem variant="card" value={value} aria-label={label} disabled={disabled} className={cn(className)}>
      {Icon ? <Icon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" /> : null}
      <span className="flex min-w-0 flex-col">
        <span className="font-medium text-foreground">{label}</span>
        {description ? <span className="text-xs text-muted-foreground">{description}</span> : null}
      </span>
    </RadioGroupItem>
  );
}
