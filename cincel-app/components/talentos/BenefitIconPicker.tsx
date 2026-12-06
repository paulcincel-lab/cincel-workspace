"use client";

import { useId, useMemo, useState } from "react";

import { BenefitIcon } from "@/components/talentos/BenefitIcon";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { resolveIconName } from "@/components/widgets/EntityCardGrid";
import { iconNames } from "lucide-react/dynamic";

/** Icons offered before the person types a search. */
export const SUGGESTED_BENEFIT_ICONS: readonly string[] = [
  "heart-pulse",
  "stethoscope",
  "dumbbell",
  "graduation-cap",
  "book-open",
  "utensils",
  "coffee",
  "car",
  "bus",
  "bike",
  "plane",
  "house",
  "baby",
  "piggy-bank",
  "shield-check",
  "smile",
  "sun",
  "gift",
  "calendar-heart",
  "laptop",
  "wifi",
  "phone",
  "music",
  "trophy",
];

export const ICON_PICKER_LIMIT = 36;

/** The names to show for a search: the suggestions when empty, otherwise lucide names that contain it. */
export function iconPickerMatches(query: string): string[] {
  const needle = query.trim().toLowerCase().replace(/\s+/g, "-");
  if (!needle) return [...SUGGESTED_BENEFIT_ICONS];
  return (iconNames as readonly string[]).filter((name) => name.includes(needle)).slice(0, ICON_PICKER_LIMIT);
}

export type BenefitIconPickerProps = {
  value: string | null;
  onChange(value: string | null): void;
  id?: string;
};

/** Search-and-pick of a lucide icon for a prestación. */
export function BenefitIconPicker({ value, onChange, id }: BenefitIconPickerProps) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const [query, setQuery] = useState("");
  const matches = useMemo(() => iconPickerMatches(query), [query]);
  const selected = resolveIconName(value ?? undefined);

  return (
    <div className="flex flex-col gap-2">
      <Input
        id={inputId}
        type="search"
        value={query}
        placeholder="Buscar un ícono (por ejemplo, salud)"
        autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
      />
      <div role="group" aria-label="Íconos" className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
        {matches.map((name) => (
          <Button
            key={name}
            type="button"
            size="icon"
            variant={selected === name ? "secondary" : "ghost"}
            aria-label={name}
            aria-pressed={selected === name}
            onClick={() => onChange(selected === name ? null : name)}
          >
            <BenefitIcon name={name} className="size-4" />
          </Button>
        ))}
      </div>
      {matches.length === 0 ? <p className="text-sm text-muted-foreground">Sin resultados.</p> : null}
    </div>
  );
}
