import { v4 as uuidv4 } from 'uuid';
import { query } from '../db/client';
import { EXERCISE_LIBRARY_SEED, type ExerciseSeedRow } from '../db/exercise-library-data';

export interface ExerciseRecord {
  id: string;
  name: string;
  muscleGroups: string[];
  movementPattern: string | null;
  equipment: string | null;
  fatigueWeight: number;
  isCustom?: boolean;
}

export interface CreateCustomExerciseInput {
  name: string;
  muscleGroups?: string[];
  movementPattern?: string;
  equipment?: string;
  fatigueWeight?: number;
  aliases?: string[];
}

export interface CatalogPromptOpts {
  hints?: string[];
  userId?: string;
  limit?: number;
}

const CATALOG_STOP_WORDS = new Set([
  'sets',
  'reps',
  'rep',
  'set',
  'kg',
  'lbs',
  'the',
  'and',
  'with',
  'for',
  'did',
  'was',
  'my',
  'today',
  'yesterday',
  'logged',
  'workout',
  'training',
  'session',
  'minutes',
  'min',
]);

let cachedGlobalMap: Map<string, ExerciseRecord> | null = null;
let cachedFullPrompt: string | null = null;

function rowFromSeed(row: ExerciseSeedRow): ExerciseRecord {
  return {
    id: row.id,
    name: row.name,
    muscleGroups: row.muscle_groups,
    movementPattern: row.movement_pattern ?? null,
    equipment: row.equipment ?? null,
    fatigueWeight: row.fatigue_weight,
  };
}

function buildMapFromSeed(): Map<string, ExerciseRecord> {
  const map = new Map<string, ExerciseRecord>();
  for (const row of EXERCISE_LIBRARY_SEED) {
    map.set(row.id, rowFromSeed(row));
  }
  return map;
}

export function getSeedExerciseLibraryMap(): Map<string, ExerciseRecord> {
  return buildMapFromSeed();
}

function rowFromDb(r: {
  id: string;
  name: string;
  muscle_groups: string[];
  movement_pattern: string | null;
  equipment: string | null;
  fatigue_weight: number;
}): ExerciseRecord {
  return {
    id: r.id,
    name: r.name,
    muscleGroups: r.muscle_groups ?? [],
    movementPattern: r.movement_pattern,
    equipment: r.equipment,
    fatigueWeight: Number(r.fatigue_weight),
  };
}

async function loadGlobalExerciseLibraryMap(): Promise<Map<string, ExerciseRecord>> {
  if (cachedGlobalMap) return cachedGlobalMap;

  try {
    const rows = await query<{
      id: string;
      name: string;
      muscle_groups: string[];
      movement_pattern: string | null;
      equipment: string | null;
      fatigue_weight: number;
    }>('SELECT id, name, muscle_groups, movement_pattern, equipment, fatigue_weight FROM exercises ORDER BY name ASC');

    if (rows.length > 0) {
      const map = new Map<string, ExerciseRecord>();
      for (const r of rows) {
        map.set(r.id, rowFromDb(r));
      }
      cachedGlobalMap = map;
      return map;
    }
  } catch {
    // Table may not exist in some test envs — fall through to seed.
  }

  cachedGlobalMap = buildMapFromSeed();
  return cachedGlobalMap;
}

async function loadUserCustomExercises(userId: string): Promise<ExerciseRecord[]> {
  try {
    const rows = await query<{
      id: string;
      name: string;
      muscle_groups: string[];
      movement_pattern: string | null;
      equipment: string | null;
      fatigue_weight: number;
    }>(
      `SELECT id, name, muscle_groups, movement_pattern, equipment, fatigue_weight
       FROM user_custom_exercises
       WHERE user_id = $1
       ORDER BY name ASC`,
      [userId]
    );

    return rows.map((r) => ({ ...rowFromDb(r), isCustom: true }));
  } catch {
    return [];
  }
}

export async function loadExerciseLibraryMap(userId?: string): Promise<Map<string, ExerciseRecord>> {
  const map = new Map(await loadGlobalExerciseLibraryMap());
  if (!userId) return map;

  for (const custom of await loadUserCustomExercises(userId)) {
    map.set(custom.id, custom);
  }
  return map;
}

export function resetExerciseLibraryCache(): void {
  cachedGlobalMap = null;
  cachedFullPrompt = null;
}

export function extractCatalogHints(text: string): string[] {
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !CATALOG_STOP_WORDS.has(w) && !/^\d+$/.test(w));

  const hints = new Set(words);

  // Multi-word lifts often appear as "leg press", "bench press", etc.
  const phrases = text.toLowerCase().match(/[a-z]{3,}(?:\s+[a-z]{3,}){1,2}/g) ?? [];
  for (const phrase of phrases) {
    const trimmed = phrase.trim();
    if (trimmed.length >= 6) hints.add(trimmed);
  }

  return [...hints];
}

export function searchExerciseCatalog(
  map: Map<string, ExerciseRecord>,
  queryText: string,
  limit = 20
): ExerciseRecord[] {
  const terms = queryText
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (!terms.length) {
    return [...map.values()].slice(0, limit);
  }

  const fullQuery = queryText.toLowerCase().trim();
  const scored: Array<{ ex: ExerciseRecord; score: number }> = [];

  for (const ex of map.values()) {
    const idHay = ex.id.replace(/_/g, ' ');
    const nameLower = ex.name.toLowerCase();
    const hay = `${idHay} ${ex.name} ${ex.muscleGroups.join(' ')} ${ex.movementPattern ?? ''} ${ex.equipment ?? ''}`.toLowerCase();
    let score = 0;

    if (fullQuery) {
      if (nameLower === fullQuery || idHay === fullQuery) score += 200;
      else if (nameLower.includes(fullQuery) || idHay.includes(fullQuery)) score += 80;
    }

    for (const term of terms) {
      if (ex.id === term) score += 120;
      else if (ex.id.includes(term)) score += 50;
      if (ex.name.toLowerCase() === term) score += 100;
      else if (ex.name.toLowerCase().includes(term)) score += 40;
      if (idHay.includes(term)) score += 35;
      if (ex.muscleGroups.some((m) => m.includes(term))) score += 25;
      if (hay.includes(term)) score += 10;
    }

    if (ex.isCustom) score += 5;
    if (score > 0) scored.push({ ex, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.ex.name.localeCompare(b.ex.name))
    .slice(0, limit)
    .map((s) => s.ex);
}

function formatCatalogLines(exercises: ExerciseRecord[]): string[] {
  return exercises.map((ex) => {
    const muscles = ex.muscleGroups.join(', ');
    const custom = ex.isCustom ? ' [custom]' : '';
    return `${ex.id} | ${ex.name}${custom} | ${muscles}`;
  });
}

export async function getExerciseCatalogPromptSection(opts?: CatalogPromptOpts): Promise<string> {
  const useFullCache = !opts?.hints?.length && !opts?.userId;
  if (useFullCache && cachedFullPrompt) return cachedFullPrompt;

  const limit = opts?.limit ?? 50;
  const map = await loadExerciseLibraryMap(opts?.userId);
  const header = [
    'EXERCISE LIBRARY — set canonical_id to exactly one id below for each exercise.',
    'If the athlete is vague (e.g. only "squat" with no style), set needs_clarification and ask which variant — do NOT guess.',
    'If confident from context (e.g. "low bar squat 5x5"), pick the matching id.',
    'Custom exercises (marked [custom]) belong to this athlete only.',
    '',
  ];

  let picks: ExerciseRecord[];

  if (opts?.hints?.length) {
    const seen = new Set<string>();
    picks = [];
    for (const hint of opts.hints) {
      for (const ex of searchExerciseCatalog(map, hint, 15)) {
        if (!seen.has(ex.id)) {
          seen.add(ex.id);
          picks.push(ex);
        }
      }
    }
    for (const ex of map.values()) {
      if (ex.isCustom && !seen.has(ex.id)) {
        seen.add(ex.id);
        picks.push(ex);
      }
    }
    picks = picks.slice(0, limit);
    header.push(`Showing ${picks.length} best matches from ${map.size} total exercises.`);
    header.push('');
  } else {
    picks = [...map.values()];
  }

  const body = formatCatalogLines(picks);
  const prompt = [...header, ...body].join('\n');

  if (useFullCache) cachedFullPrompt = prompt;
  return prompt;
}

export async function searchExercisesForUser(
  userId: string | undefined,
  queryText: string,
  limit = 20
): Promise<ExerciseRecord[]> {
  const map = await loadExerciseLibraryMap(userId);
  return searchExerciseCatalog(map, queryText, limit);
}

export async function createUserCustomExercise(
  userId: string,
  input: CreateCustomExerciseInput
): Promise<ExerciseRecord> {
  const name = input.name.trim();
  if (!name) throw new Error('Exercise name is required');

  const id = `custom_${uuidv4().replace(/-/g, '')}`;
  const muscleGroups = input.muscleGroups?.length ? input.muscleGroups : ['general'];
  const fatigueWeight = input.fatigueWeight ?? 1.5;

  await query(
    `INSERT INTO user_custom_exercises (id, user_id, name, muscle_groups, movement_pattern, equipment, fatigue_weight)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      userId,
      name,
      muscleGroups,
      input.movementPattern ?? null,
      input.equipment ?? null,
      fatigueWeight,
    ]
  );

  for (const alias of input.aliases ?? []) {
    const normalized = alias.trim().toLowerCase();
    if (!normalized) continue;
    await query(
      `INSERT INTO user_exercise_aliases (user_id, exercise_id, alias)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, alias) DO NOTHING`,
      [userId, id, normalized]
    );
  }

  return {
    id,
    name,
    muscleGroups,
    movementPattern: input.movementPattern ?? null,
    equipment: input.equipment ?? null,
    fatigueWeight,
    isCustom: true,
  };
}

export function validateExerciseCanonicalIds(
  exercises: Array<{ name: string; canonicalId?: string | null }>,
  library: Map<string, ExerciseRecord>
): string[] {
  const clarifications: string[] = [];

  for (const ex of exercises) {
    const id = ex.canonicalId?.trim();
    if (!id) {
      clarifications.push(
        `Which exercise is "${ex.name}"? Name the exact lift (e.g. back squat vs front squat vs goblet squat) so I can log it correctly.`
      );
      continue;
    }
    if (!library.has(id)) {
      clarifications.push(
        `"${ex.name}" mapped to unknown id "${id}". Pick an exercise from the library or describe the lift more specifically.`
      );
    }
  }

  return clarifications;
}

export function formatWorkoutClarificationMessage(needs: string[]): string {
  if (!needs.length) return 'Need a bit more detail before I can log that workout.';
  if (needs.length === 1) return needs[0];
  return needs.map((q, i) => `${i + 1}. ${q}`).join('\n');
}

export async function seedExerciseLibrary(): Promise<{ total: number; inserted: number }> {
  let inserted = 0;

  for (const row of EXERCISE_LIBRARY_SEED) {
    const existing = await query<{ id: string }>('SELECT id FROM exercises WHERE id = $1', [row.id]);
    await query(
      `INSERT INTO exercises (id, name, muscle_groups, movement_pattern, equipment, fatigue_weight)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         muscle_groups = EXCLUDED.muscle_groups,
         movement_pattern = EXCLUDED.movement_pattern,
         equipment = EXCLUDED.equipment,
         fatigue_weight = EXCLUDED.fatigue_weight`,
      [
        row.id,
        row.name,
        row.muscle_groups,
        row.movement_pattern ?? null,
        row.equipment ?? null,
        row.fatigue_weight,
      ]
    );
    if (!existing.length) inserted++;

    for (const alias of row.aliases) {
      const normalized = alias.trim().toLowerCase();
      if (!normalized) continue;
      await query(
        `INSERT INTO exercise_aliases (exercise_id, alias)
         VALUES ($1, $2)
         ON CONFLICT (alias) DO NOTHING`,
        [row.id, normalized]
      );
    }
  }

  resetExerciseLibraryCache();
  return { total: EXERCISE_LIBRARY_SEED.length, inserted };
}
