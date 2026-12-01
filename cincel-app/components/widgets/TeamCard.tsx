import { AvatarGroup } from "@/components/v2/status/AvatarGroup";
import { AvatarCircle } from "@/components/v2/status/PersonAvatar";
import { Badge } from "@/components/ui/shadcn/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/shadcn/card";
import { TEAM_LOAD_LEVEL_LABEL, type TeamLoadLevel } from "@/lib/types/proyectos-v2";

/**
 * The Responsable row plus "Equipo y carga" from the `TeamLoadWidget` data,
 * with the avatar group and a badge for the load level (plan P10).
 */
export type TeamCardMember = { staffId: string; name: string; photoUrl?: string | null; loadPct: number | null };

export type TeamCardProps = {
  manager: { staffId: string; name: string; photoUrl?: string | null } | null;
  members: TeamCardMember[];
  /** Null hides the badge (no member has a capacity). */
  level: TeamLoadLevel | null;
  className?: string;
};

const LEVEL_VARIANT = { baja: "success", media: "warning", alta: "destructive" } as const;

export function TeamCard({ manager, members, level, className }: TeamCardProps) {
  return (
    <Card data-slot="team-card" className={className}>
      <CardHeader>
        <CardTitle>Equipo y carga</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          {manager ? (
            <>
              <AvatarCircle id={manager.staffId} name={manager.name} imageSrc={manager.photoUrl ?? undefined} size="md" decorative />
              <div className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground">Responsable</span>
                <span className="truncate text-sm font-medium text-foreground">{manager.name}</span>
              </div>
            </>
          ) : (
            <div className="flex min-w-0 flex-col">
              <span className="text-xs text-muted-foreground">Responsable</span>
              <span className="text-sm text-muted-foreground">Sin responsable</span>
            </div>
          )}
        </div>

        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground">Este proyecto aún no tiene equipo</p>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <AvatarGroup
              size="md"
              people={members.map((m) => ({ id: m.staffId, name: m.name, imageSrc: m.photoUrl ?? undefined }))}
            />
            {level ? (
              <Badge variant={LEVEL_VARIANT[level]} data-level={level}>
                Carga {TEAM_LOAD_LEVEL_LABEL[level].toLowerCase()}
              </Badge>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
