"use client";

import { RadioGroupItem } from "@/components/ui/shadcn/radio-group";
import { cn } from "@/lib/utils";

/**
 * The `chip` variant of shadcn `radio-group` items: a dot chip, checked with `secondary` and `secondary-border`.
 * Native radios. Render inside a `RadioGroup`.
 */
export type ChipRadioProps = {
  value: string;
  label: string;
  disabled?: boolean;
  className?: string;
};

export function ChipRadio({ value, label, disabled, className }: ChipRadioProps) {
  return (
    <RadioGroupItem variant="chip" value={value} aria-label={label} disabled={disabled} className={cn(className)}>
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
      <span>{label}</span>
    </RadioGroupItem>
  );
}
