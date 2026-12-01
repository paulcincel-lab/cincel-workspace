import type { TeamLoadLevel } from "@/lib/types/proyectos-v2";

/**
 * Proyectos v2 contract stub (#1197; #1201 owns the body): the Responsable
 * row plus "Equipo y carga" from the `TeamLoadWidget` data, with the avatar
 * group and a badge for the load level. Renders nothing for now.
 */
export type TeamCardMember = { staffId: string; name: string; photoUrl?: string | null; loadPct: number | null };

export type TeamCardProps = {
  manager: { staffId: string; name: string; photoUrl?: string | null } | null;
  members: TeamCardMember[];
  /** Null hides the badge (no member has a capacity). */
  level: TeamLoadLevel | null;
  className?: string;
};

export function TeamCard(props: TeamCardProps) {
  void props;
  return null;
}
