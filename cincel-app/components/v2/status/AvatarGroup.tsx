import { AvatarGroup as AvatarGroupRoot, AvatarGroupCount } from "@/components/ui/shadcn/avatar";
import { AvatarCircle, type PersonAvatarSize } from "@/components/v2/status/PersonAvatar";
import { cn } from "@/lib/utils";

export type AvatarGroupPerson = {
  id: string;
  name: string;
  initials?: string;
  imageSrc?: string;
};

/** Avatars shown before the "+N" count. */
export const AVATAR_GROUP_CAP = 4;

/** The first `cap` people and how many more there are (the "+N"). */
export function capAvatarGroup<T>(people: readonly T[], cap: number = AVATAR_GROUP_CAP): { shown: T[]; extra: number } {
  return { shown: people.slice(0, cap), extra: Math.max(0, people.length - cap) };
}

/** The single accessible label of the group: every name, comma separated. */
export function avatarGroupLabel(people: readonly { name: string }[]): string {
  return people.map((p) => p.name).join(", ");
}

/**
 * Overlapping `PersonAvatar` circles (6 px overlap, 2 px `card` ring), "+N"
 * after `cap`. One `aria-label` lists the names; `decorative` hides the group
 * when a sibling text already says it.
 */
export function AvatarGroup({
  people,
  cap = AVATAR_GROUP_CAP,
  size = "sm",
  decorative = false,
  className,
}: {
  people: readonly AvatarGroupPerson[];
  cap?: number;
  size?: PersonAvatarSize;
  decorative?: boolean;
  className?: string;
}) {
  const { shown, extra } = capAvatarGroup(people, cap);
  if (shown.length === 0) return null;
  return (
    <AvatarGroupRoot
      role={decorative ? undefined : "group"}
      aria-hidden={decorative ? "true" : undefined}
      aria-label={decorative ? undefined : avatarGroupLabel(people)}
      className={cn("-space-x-1.5 *:data-[slot=avatar]:ring-card", className)}
    >
      {shown.map((p) => (
        <AvatarCircle key={p.id} id={p.id} name={p.name} initials={p.initials} imageSrc={p.imageSrc} size={size} decorative />
      ))}
      {extra > 0 ? (
        <AvatarGroupCount className={cn(size === "md" ? "size-9 text-xs" : "size-6 text-[10px]", "ring-card")}>
          +{extra}
        </AvatarGroupCount>
      ) : null}
    </AvatarGroupRoot>
  );
}
