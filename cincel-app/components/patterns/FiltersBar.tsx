"use client";

import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";

/**
 * Filters row (redesign FE §4.11): chips with `aria-pressed` and URL hrefs,
 * selects and search. Extends `TaskMemberProjectFilters`: the same pressed
 * toggle chips and project select, generalized. Chips are links, so the filter
 * state lives in the URL (server-readable, no client-only state); the selects
 * slot takes the page's comboboxes (or `TaskMemberProjectFilters` itself).
 * The search field comes first, then the chips and selects, as in the mocks.
 * The bar is not style-aware and renders the same in every presentation style.
 */
export type FiltersBarChip = {
  key: string;
  label: string;
  count?: number;
  /** CSS custom property (e.g. `--chart-2`) for the chip's color square. */
  colorVar?: string;
  pressed: boolean;
  href: string;
  /**
   * Client-side filter: a plain click calls it instead of following `href`
   * (no server render); the link still opens in a new tab with a modifier.
   */
  onSelect?(): void;
};

/** A labeled select ("Etapa: Todas"): `value` null means the "all" option. */
export type FiltersBarField = {
  key: string;
  /** "Etapa", "Estado", "Responsable". */
  label: string;
  /** Text of the "all" option, shown after the label ("Todas", "Todos"). */
  allLabel: string;
  value: string | null;
  options: readonly { value: string; label: string }[];
  onChange(value: string | null): void;
};

export type FiltersBarProps = {
  chips?: FiltersBarChip[];
  selects?: ReactNode[];
  /** Labeled selects rendered after `selects`. */
  fields?: FiltersBarField[];
  search?: { value: string; placeholder: string; onChange(v: string): void };
};

/** `--x` → `var(--x)`; an already wrapped `var(--x)` passes through. */
export function colorVarValue(colorVar: string): string {
  const v = colorVar.trim();
  return v.startsWith("--") ? `var(${v})` : v;
}

function FilterChip({ chip }: { chip: FiltersBarChip }) {
  const swatch: CSSProperties | undefined = chip.colorVar ? { background: colorVarValue(chip.colorVar) } : undefined;
  return (
    <Button
      variant={chip.pressed ? "default" : "outline"}
      size="sm"
      nativeButton={false}
      aria-pressed={chip.pressed}
      data-state={chip.pressed ? "on" : "off"}
      render={
        <Link
          href={chip.href}
          replace
          scroll={false}
          onClick={
            chip.onSelect
              ? (event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                  event.preventDefault();
                  chip.onSelect?.();
                }
              : undefined
          }
        />
      }
    >
      {swatch ? <span aria-hidden="true" data-slot="chip-swatch" className="size-2.5 rounded-sm" style={swatch} /> : null}
      <span>{chip.label}</span>
      {chip.count !== undefined ? (
        <span data-slot="chip-count" className="tabular-nums">
          {chip.count}
        </span>
      ) : null}
    </Button>
  );
}

const ALL_VALUE = "__all__";

function FilterField({ field }: { field: FiltersBarField }) {
  const items: Record<string, string> = { [ALL_VALUE]: field.allLabel };
  for (const o of field.options) items[o.value] = o.label;
  const current = field.value ?? ALL_VALUE;
  const currentLabel = items[current] ?? field.allLabel;
  return (
    <Select
      items={items}
      value={current}
      onValueChange={(v) => field.onChange(!v || v === ALL_VALUE ? null : (v as string))}
    >
      <SelectTrigger aria-label={`${field.label}: ${currentLabel}`} className="h-9 w-auto min-w-32 text-sm">
        <span className="text-muted-foreground">{field.label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_VALUE}>{field.allLabel}</SelectItem>
        {field.options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function FiltersBar({ chips, selects, fields, search }: FiltersBarProps) {
  const chipList = chips ?? [];
  const selectList = selects ?? [];
  const fieldList = fields ?? [];
  if (chipList.length === 0 && selectList.length === 0 && fieldList.length === 0 && !search) return null;

  return (
    <div data-slot="filters-bar" className="flex flex-wrap items-center gap-2">
      {search ? (
        <div className="w-full sm:w-64">
          <Input
            type="search"
            aria-label={search.placeholder}
            placeholder={search.placeholder}
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
          />
        </div>
      ) : null}
      {chipList.length > 0 ? (
        <div role="group" aria-label="Filtros" className="flex flex-wrap items-center gap-1.5">
          {chipList.map((chip) => (
            <FilterChip key={chip.key} chip={chip} />
          ))}
        </div>
      ) : null}
      {selectList.map((select, i) => (
        <div key={i} data-slot="filters-bar-select" className="flex items-center">
          {select}
        </div>
      ))}
      {fieldList.map((field) => (
        <div key={field.key} data-slot="filters-bar-field" className="flex items-center">
          <FilterField field={field} />
        </div>
      ))}
    </div>
  );
}
