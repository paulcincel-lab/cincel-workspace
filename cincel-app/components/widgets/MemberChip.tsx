/**
 * Proyectos v2 contract stub (#1197; #1200 owns the body): `PersonAvatar`
 * and the name in a `muted` pill with a 26 px remove button ("Quitar a ... del
 * equipo"). Renders nothing for now.
 */
export type MemberChipProps = {
  staffId: string;
  name: string;
  photoUrl?: string | null;
  /** Without it the chip has no remove button. */
  onRemove?: (staffId: string) => void;
  className?: string;
};

export function MemberChip(props: MemberChipProps) {
  void props;
  return null;
}
