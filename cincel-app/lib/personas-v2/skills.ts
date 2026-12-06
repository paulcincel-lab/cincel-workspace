import type { PersonaSkill } from "@/lib/types/talentos-v2";

/** Case and accents folded, the way the unique index compares labels. */
export function foldSkill(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/** Labels the person already has, folded. */
export function ownedSkillKeys(skills: readonly Pick<PersonaSkill, "label">[]): Set<string> {
  return new Set(skills.map((s) => foldSkill(s.label)));
}

/**
 * Suggestions for a person: the labels used in the team that the person does
 * not have, one per folded label (the spelling most used wins), the most used
 * first and then alphabetical.
 */
export function buildSkillSuggestions(teamLabels: readonly string[], own: readonly Pick<PersonaSkill, "label">[], limit = 30): string[] {
  const owned = ownedSkillKeys(own);
  const groups = new Map<string, Map<string, number>>();
  for (const raw of teamLabels) {
    const label = raw.trim();
    const key = foldSkill(label);
    if (!key || owned.has(key)) continue;
    const spellings = groups.get(key) ?? new Map<string, number>();
    spellings.set(label, (spellings.get(label) ?? 0) + 1);
    groups.set(key, spellings);
  }
  const ranked = [...groups.values()].map((spellings) => {
    const total = [...spellings.values()].reduce((a, b) => a + b, 0);
    const best = [...spellings.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))[0][0];
    return { label: best, total };
  });
  ranked.sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "es"));
  return ranked.slice(0, limit).map((r) => r.label);
}

/** Suggestions that match what the person is typing (folded substring); all of them when empty. */
export function filterSuggestions(suggestions: readonly string[], typed: string): string[] {
  const q = foldSkill(typed);
  return q ? suggestions.filter((s) => foldSkill(s).includes(q)) : [...suggestions];
}

/** `ids` with `id` moved one step (-1 up, +1 down); the same order at the edges. */
export function moveSkill(ids: readonly string[], id: string, delta: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + delta;
  if (from === -1 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}
