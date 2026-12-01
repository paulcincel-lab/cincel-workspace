"use client";

import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/shadcn/button";
import { Checkbox } from "@/components/ui/shadcn/checkbox";
import { Input } from "@/components/ui/shadcn/input";
import { ProgressBar } from "@/components/widgets/ProgressBar";
import { shortDate } from "@/lib/proyectos/project-summary";
import { cn } from "@/lib/utils";

/**
 * "Lo que sigue": a check box per item, a progress bar with the done count and
 * the quick-add. The list never keeps its own copy of the items; the parent
 * owns them and answers `onToggle` / `onAdd`.
 */
export type NextUpItem = { id: string; title: string; dueOn: string | null; done: boolean };

export type NextUpListProps = {
  items: NextUpItem[];
  onToggle?: (id: string, done: boolean) => void;
  /** Without it the quick-add row is hidden. */
  onAdd?: (title: string) => void;
  className?: string;
};

export function NextUpList({ items, onToggle, onAdd, className }: NextUpListProps) {
  const [draft, setDraft] = useState("");
  const headingId = useId();
  const inputId = useId();
  const done = items.filter((item) => item.done).length;
  const pct = items.length > 0 ? Math.round((done / items.length) * 100) : 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = draft.trim();
    if (!title || !onAdd) return;
    onAdd(title);
    setDraft("");
  }

  return (
    <section aria-labelledby={headingId} data-slot="next-up-list" className={cn("flex min-w-0 flex-col gap-3", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 id={headingId} className="text-[15px] font-semibold text-foreground">
          Lo que sigue
        </h2>
        {items.length > 0 ? (
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {done} de {items.length}
          </span>
        ) : null}
      </div>

      {items.length > 0 ? (
        <>
          <ProgressBar value={pct} label={`${done} de ${items.length} completadas`} />
          <ul className="flex flex-col">
            {items.map((item) => {
              const labelId = `${inputId}-${item.id}`;
              return (
                <li key={item.id} className="flex items-center gap-3 border-b border-border py-2 last:border-b-0">
                  <Checkbox
                    checked={item.done}
                    disabled={!onToggle}
                    aria-labelledby={labelId}
                    onCheckedChange={(checked) => onToggle?.(item.id, checked === true)}
                  />
                  <span id={labelId} className={cn("min-w-0 flex-1 truncate text-sm text-foreground", item.done && "text-muted-foreground line-through")}>
                    {item.title}
                  </span>
                  {item.dueOn ? (
                    <time dateTime={item.dueOn} className="flex-none font-mono text-xs text-muted-foreground tabular-nums">
                      {shortDate(item.dueOn)}
                    </time>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">No hay tareas abiertas</p>
      )}

      {onAdd ? (
        <form onSubmit={submit} className="flex items-center gap-2">
          <label htmlFor={inputId} className="sr-only">
            Nueva tarea
          </label>
          <Input id={inputId} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Agregar una tarea" />
          <Button type="submit" variant="secondary" disabled={draft.trim() === ""}>
            Agregar
          </Button>
        </form>
      ) : null}
    </section>
  );
}
