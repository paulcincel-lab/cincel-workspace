"use client";

import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { Input } from "@/components/ui/shadcn/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { TableCell, TableRow } from "@/components/ui/shadcn/table";
import { PROSPECTOS_COPY } from "@/components/widgets/prospectos-parts";
import { catalogOptions } from "@/lib/query/options/catalog";
import { parseValueInput } from "@/lib/proyectos-v2/prospectos";

/**
 * The first line of the Prospectos list (#1211): name, client and estimated
 * value. Enter adds the prospect (it enters as En revisión) and clears the
 * line for the next one; the row shows at once, the caller's `onAdd` is
 * optimistic. Clients load on first focus. Keyboard only: Tab walks the three
 * fields, Enter adds from any of them.
 */
export type ProspectQuickAddProps = {
  /** `row` is a table row (`colSpan` columns); `card` is a block above the cards. */
  variant: "row" | "card";
  colSpan?: number;
  onAdd(draft: { name: string; client: { id: string; name: string } | null; estimatedValueMxn: number | null }): void;
};

const NO_CLIENT = "none";

export function ProspectQuickAdd({ variant, colSpan = 1, onAdd }: ProspectQuickAddProps): ReactNode {
  const ids = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [clientId, setClientId] = useState<string>(NO_CLIENT);
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clients = useQuery({ ...catalogOptions.contacts("cliente"), enabled: touched });
  const options = clients.data ?? [];
  const items: Record<string, string> = { [NO_CLIENT]: PROSPECTOS_COPY.noClient };
  for (const c of options) items[c.id] = c.name;

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Escribe el nombre del proyecto.");
      nameRef.current?.focus();
      return;
    }
    const parsed = parseValueInput(value);
    if (parsed === undefined) {
      setError("El valor debe ser un número, por ejemplo 1200000.");
      return;
    }
    const client = clientId === NO_CLIENT ? null : (options.find((c) => c.id === clientId) ?? null);
    onAdd({ name: trimmed, client: client ? { id: client.id, name: client.name } : null, estimatedValueMxn: parsed });
    setName("");
    setValue("");
    setClientId(NO_CLIENT);
    setError(null);
    nameRef.current?.focus();
  }

  function onEnter(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  const body = (
    <div data-slot="prospect-quick-add" className="flex min-w-0 flex-col gap-1.5" onFocusCapture={() => setTouched(true)}>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          ref={nameRef}
          aria-label="Nombre del prospecto"
          placeholder="+ Nuevo prospecto: nombre del proyecto"
          maxLength={160}
          value={name}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${ids}-hint`}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={onEnter}
          className="min-w-48 flex-[2_1_14rem]"
        />
        <div className="min-w-40 flex-[1_1_10rem]">
          <Select
            items={items}
            value={clientId}
            onValueChange={(v) => {
              if (typeof v === "string") setClientId(v);
            }}
          >
            <SelectTrigger aria-label="Cliente">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_CLIENT}>{PROSPECTOS_COPY.noClient}</SelectItem>
              {options.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Input
          aria-label="Valor estimado en MXN"
          placeholder="Valor MXN"
          inputMode="decimal"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
          }}
          onKeyDown={onEnter}
          className="w-32 font-mono"
        />
      </div>
      <p id={`${ids}-hint`} role={error ? "alert" : undefined} className={error ? "text-xs text-destructive-ink" : "text-xs text-muted-foreground"}>
        {error ?? PROSPECTOS_COPY.quickAddHint}
      </p>
    </div>
  );

  if (variant === "card") {
    return <div className="rounded-lg border border-dashed bg-card p-3">{body}</div>;
  }
  return (
    <TableRow data-slot="quick-add-row">
      <TableCell colSpan={colSpan} className="whitespace-normal">
        {body}
      </TableCell>
    </TableRow>
  );
}
