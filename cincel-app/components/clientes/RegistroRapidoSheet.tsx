import type { PotencialDraft } from "@/lib/types/clientes-v2";

/**
 * Clientes/Talentos v2 contract stub (#1271): the right-side "Registro rápido" sheet that creates a prospect project and its contact. Renders nothing for now.
 */
export type RegistroRapidoSheetProps = {
  /** Prefills the form, e.g. when it opens from a row. */
  initial?: Partial<PotencialDraft>;
};

export function RegistroRapidoSheet(props: RegistroRapidoSheetProps) {
  void props;
  return null;
}
