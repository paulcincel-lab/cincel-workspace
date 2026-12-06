import { Gift } from "lucide-react";
import { DynamicIcon } from "lucide-react/dynamic";

import { resolveIconName } from "@/components/widgets/EntityCardGrid";

/** The lucide icon of a prestación; the default one (a gift) when it has none or the name is unknown. */
export function BenefitIcon({ name, className }: { name: string | null | undefined; className?: string }) {
  const resolved = resolveIconName(name ?? undefined);
  if (!resolved) return <Gift aria-hidden="true" className={className} />;
  return <DynamicIcon name={resolved} aria-hidden="true" className={className} />;
}
