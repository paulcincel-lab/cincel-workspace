"use client";

import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";

import { SettingsSection } from "@/components/patterns/SettingsSection";
import { Button } from "@/components/ui/shadcn/button";
import { Input } from "@/components/ui/shadcn/input";
import { Label } from "@/components/ui/shadcn/label";
import { Progress } from "@/components/ui/shadcn/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/shadcn/select";
import { Switch } from "@/components/ui/shadcn/switch";
import { deleteUsageLimitAction, saveUsageLimitAction } from "@/lib/actions/usage-limits-actions";
import type { UsageLimitPerson } from "@/lib/metering/limits-settings";
import { DEFAULT_USAGE_ALERT_AT } from "@/lib/metering/schemas";
import type { UsageLimit, UsageLimitInput, UsageVsLimit } from "@/lib/metering/types";
import { qk } from "@/lib/query/keys";
import { useActionMutation } from "@/lib/query/mutation";
import { usageLimitsOptions } from "@/lib/query/options/consumo-limites";

const nf = new Intl.NumberFormat("es-MX");

/** "80, 100" → [80, 100]; anything that is not a whole percent from 1 to 200 is dropped. */
export function parseAlertAt(text: string): number[] {
  const values = text
    .split(/[\s,]+/)
    .map((t) => Number(t))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 200);
  return [...new Set(values)].sort((a, b) => a - b).slice(0, 5);
}

function LimitEditor({
  title,
  staffId,
  limit,
  usage,
  onRemoved,
}: {
  title: string;
  staffId: string | null;
  limit: UsageLimit | null;
  usage: UsageVsLimit | undefined;
  onRemoved?: () => void;
}) {
  const [tokens, setTokens] = useState(limit ? String(limit.monthlyTokens) : "");
  const [alertText, setAlertText] = useState((limit?.alertAt ?? DEFAULT_USAGE_ALERT_AT).join(", "));
  const [stop, setStop] = useState(limit?.stopOnLimit ?? false);
  const [formError, setFormError] = useState<string | null>(null);
  const id = staffId ?? "workspace";

  const save = useActionMutation(saveUsageLimitAction, {
    invalidate: [qk.consumo.limits()],
    successToast: "Límite guardado.",
    onFormError: setFormError,
  });
  const remove = useActionMutation(deleteUsageLimitAction, {
    invalidate: [qk.consumo.limits()],
    successToast: "Límite eliminado.",
    onFormError: setFormError,
  });

  const monthlyTokens = Number(tokens.replace(/[\s,]/g, ""));
  const valid = Number.isInteger(monthlyTokens) && monthlyTokens > 0 && parseAlertAt(alertText).length > 0;
  const submit = () => {
    setFormError(null);
    const input: UsageLimitInput = { staffId, monthlyTokens, alertAt: parseAlertAt(alertText), stopOnLimit: stop };
    save.mutate(input);
  };

  return (
    <div className="flex flex-col gap-3 py-2">
      <p className="text-sm font-medium">{title}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`limit-${id}`}>Límite mensual de tokens</Label>
          <Input id={`limit-${id}`} inputMode="numeric" value={tokens} onChange={(e) => setTokens(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`alert-${id}`}>Avisar al llegar a (%)</Label>
          <Input id={`alert-${id}`} value={alertText} onChange={(e) => setAlertText(e.target.value)} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Switch id={`stop-${id}`} checked={stop} onCheckedChange={setStop} />
        <Label htmlFor={`stop-${id}`}>Detener al asistente al llegar al límite</Label>
      </div>
      {usage && usage.limitTokens !== null && usage.usedPct !== null ? (
        <div className="flex flex-col gap-1">
          <Progress value={Math.min(100, usage.usedPct)} aria-label="Consumo del mes frente al límite" />
          <p className="text-xs text-muted-foreground">
            {nf.format(usage.usedTokens)} de {nf.format(usage.limitTokens)} tokens este mes ({usage.usedPct} %)
          </p>
        </div>
      ) : null}
      {formError ? <p role="alert" className="text-sm text-destructive">{formError}</p> : null}
      <div className="flex gap-2">
        <Button type="button" onClick={submit} disabled={!valid || save.isPending}>
          Guardar
        </Button>
        {limit ? (
          <Button
            type="button"
            variant="outline"
            disabled={remove.isPending}
            onClick={() => {
              setFormError(null);
              remove.mutate({ staffId }, { onSuccess: () => onRemoved?.() });
            }}
          >
            Quitar límite
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** Ajustes › Consumo › Alertas (#1191): the workspace limit and the optional per-person limits. */
export function ConsumoAlertasCard() {
  const { data } = useSuspenseQuery(usageLimitsOptions());
  const [adding, setAdding] = useState<string | null>(null);
  const withLimit = new Set(data.people.map((l) => l.staffId));
  const nameOf = (id: string | null) => data.staff.find((p: UsageLimitPerson) => p.id === id)?.name ?? "Persona";
  const available = data.staff.filter((p) => !withLimit.has(p.id));

  return (
    <SettingsSection
      title="Alertas"
      description="Define un límite mensual de tokens para el espacio de trabajo y, si quieres, por persona. Se avisa a administración al llegar a cada porcentaje."
    >
      <LimitEditor key={data.workspace?.id ?? "workspace"} title="Espacio de trabajo" staffId={null} limit={data.workspace} usage={data.usage.workspace} />
      {data.people.map((limit) => (
        <LimitEditor key={limit.id} title={nameOf(limit.staffId)} staffId={limit.staffId} limit={limit} usage={data.usage[limit.staffId ?? "workspace"]} />
      ))}
      {adding ? (
        <LimitEditor key={`new-${adding}`} title={nameOf(adding)} staffId={adding} limit={null} usage={undefined} onRemoved={() => setAdding(null)} />
      ) : available.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="limit-add-person">Agregar límite por persona</Label>
          <Select value="" onValueChange={(v) => setAdding(typeof v === "string" && v ? v : null)}>
            <SelectTrigger id="limit-add-person">
              <SelectValue placeholder="Elige una persona" />
            </SelectTrigger>
            <SelectContent>
              {available.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
    </SettingsSection>
  );
}
