/**
 * Proyectos v2 contract stub (#1197; #1201 owns the body): today's "Lo que
 * sigue" as a widget, with a check box per item, a progress bar and its
 * quick-add. Renders nothing for now.
 */
export type NextUpItem = { id: string; title: string; dueOn: string | null; done: boolean };

export type NextUpListProps = {
  items: NextUpItem[];
  onToggle?: (id: string, done: boolean) => void;
  /** Without it the quick-add row is hidden. */
  onAdd?: (title: string) => void;
  className?: string;
};

export function NextUpList(props: NextUpListProps) {
  void props;
  return null;
}
