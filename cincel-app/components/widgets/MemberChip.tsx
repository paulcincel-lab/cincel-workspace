import { X } from "lucide-react";

import { Button } from "@/components/ui/shadcn/button";
import { AvatarCircle } from "@/components/v2/status/PersonAvatar";
import { cn } from "@/lib/utils";

/** `PersonAvatar` and the name in a `muted` pill with a 26 px remove button ("Quitar a ... del equipo"). */
export type MemberChipProps = {
  staffId: string;
  name: string;
  photoUrl?: string | null;
  /** Without it the chip has no remove button. */
  onRemove?: (staffId: string) => void;
  className?: string;
};

export function MemberChip({ staffId, name, photoUrl, onRemove, className }: MemberChipProps) {
  return (
    <span
      data-slot="member-chip"
      className={cn("inline-flex max-w-full items-center gap-2 rounded-full bg-muted py-1 pr-1 pl-1 text-sm", className)}
    >
      <AvatarCircle id={staffId} name={name} imageSrc={photoUrl ?? undefined} size="sm" decorative />
      <span className="min-w-0 truncate font-medium">{name}</span>
      {onRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Quitar a ${name} del equipo`}
          className="size-[26px] shrink-0 rounded-full"
          onClick={() => onRemove(staffId)}
        >
          <X aria-hidden="true" className="size-3.5" />
        </Button>
      ) : (
        <span className="pr-2" aria-hidden="true" />
      )}
    </span>
  );
}
