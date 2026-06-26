import { EXERCISE_CANONICAL, titleCaseWords, underscoreToSpace } from '@ai-fitness-os/shared';

function normalizeExerciseInput(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Catalog lookup for UI labels — exact name/id only (no substring fuzzy match). */
function resolveExerciseDisplay(input: string): string | null {
  const normalized = normalizeExerciseInput(input);
  if (!normalized) return null;

  if (EXERCISE_CANONICAL[normalized]) return normalized;

  const underscored = normalized.split(' ').join('_');
  for (const [key, meta] of Object.entries(EXERCISE_CANONICAL)) {
    if (meta.id === underscored) return key;
  }

  return null;
}

export function formatExerciseDisplayName(name: string, canonicalId?: string | null): string {
  const fromId = canonicalId ? resolveExerciseDisplay(canonicalId) : null;
  const fromName = resolveExerciseDisplay(name);
  const raw = fromId ?? fromName ?? name;
  return titleCaseWords(underscoreToSpace(raw));
}
