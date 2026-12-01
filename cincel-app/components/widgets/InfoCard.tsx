import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Proyectos v2 contract stub (#1197; #1201 owns the body): a card head plus a
 * `<dl>` of icon, term and value rows, for Información general and Cliente.
 * Renders nothing for now.
 */
export type InfoCardRow = { icon?: LucideIcon; term: string; value: ReactNode };

export type InfoCardProps = {
  title: string;
  rows: InfoCardRow[];
  /** A block above the rows (the company block of the Cliente card). */
  header?: ReactNode;
  /** An action in the card head, e.g. "Editar". */
  action?: ReactNode;
  className?: string;
};

export function InfoCard(props: InfoCardProps) {
  void props;
  return null;
}
