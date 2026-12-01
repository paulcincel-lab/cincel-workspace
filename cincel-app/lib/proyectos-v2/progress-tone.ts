import { etapaColorSlot } from "@/lib/etapas/etapa-color";
import type { ProgressTone } from "@/components/ui/shadcn/progress";

type EtapaToneInput = { key: string; sortOrder: number; colorSlot?: number | null };

/** The progress tone of an etapa: its chart slot (1..5), neutral outside the five slots. */
export function progressToneForEtapa(etapa: EtapaToneInput | null | undefined): ProgressTone {
  if (!etapa) return "neutral";
  return etapaColorSlot(etapa) ?? "neutral";
}

/** Clamp a percentage to 0..100 and round it. */
export function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}
