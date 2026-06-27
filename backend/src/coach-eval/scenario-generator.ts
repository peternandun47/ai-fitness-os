import type { CoachEvalScenario, EvalTurn } from './types';
import { SCENARIO_TEMPLATES, type ScenarioTemplate } from './scenario-templates';

/** Mulberry32 seeded PRNG */
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cartesianProduct(slots: Record<string, string[]>): Record<string, string>[] {
  const keys = Object.keys(slots);
  if (!keys.length) return [{}];

  let combos: Record<string, string>[] = [{}];
  for (const key of keys) {
    const next: Record<string, string>[] = [];
    for (const combo of combos) {
      for (const value of slots[key]) {
        next.push({ ...combo, [key]: value });
      }
    }
    combos = next;
  }
  return combos;
}

function templateToScenarios(template: ScenarioTemplate, startIdx: number): CoachEvalScenario[] {
  const combos = cartesianProduct(template.slots);
  return combos.map((vars, i) => {
    const idx = startIdx + i;
    const slotSlug = Object.values(vars)
      .join('-')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 48);
    const id = `gen-${template.idPrefix}-${idx}-${slotSlug}`.slice(0, 120);

    const turn: EvalTurn = {
      user: template.buildUser(vars),
      assert: {
        judgeCriteria: template.judgeCriteria,
        ...(template.structural?.actionsInclude
          ? { actionsInclude: template.structural.actionsInclude }
          : {}),
        ...(template.structural?.dbFiberG != null
          ? { dbFiberG: template.structural.dbFiberG }
          : {}),
      },
    };

    return {
      id,
      title: `${template.title} — ${Object.values(vars).slice(0, 2).join(' / ')}`,
      description: template.description,
      category: template.category,
      mode: 'live' as const,
      resetDiary: template.resetDiary,
      turns: [turn],
    };
  });
}

/** Expand all templates into a large scenario pool (typically 500+). */
export function expandAllGeneratedScenarios(): CoachEvalScenario[] {
  const out: CoachEvalScenario[] = [];
  let idx = 0;
  for (const template of SCENARIO_TEMPLATES) {
    const batch = templateToScenarios(template, idx);
    out.push(...batch);
    idx += batch.length;
  }
  return out;
}

export interface GenerateScenariosOpts {
  /** Target pool size (default: all expanded, then trim/sample). */
  count?: number;
  seed?: number;
  category?: CoachEvalScenario['category'];
}

let cachedPool: CoachEvalScenario[] | null = null;

export function getGeneratedScenarioPool(): CoachEvalScenario[] {
  if (!cachedPool) {
    cachedPool = expandAllGeneratedScenarios();
  }
  return cachedPool;
}

export function poolStats(): { total: number; byCategory: Record<string, number> } {
  const pool = getGeneratedScenarioPool();
  const byCategory: Record<string, number> = {};
  for (const s of pool) {
    byCategory[s.category] = (byCategory[s.category] ?? 0) + 1;
  }
  return { total: pool.length, byCategory };
}

/** Sample `count` scenarios from the generated pool (reproducible with seed). */
export function sampleGeneratedScenarios(opts: GenerateScenariosOpts = {}): CoachEvalScenario[] {
  let pool = getGeneratedScenarioPool();
  if (opts.category) {
    pool = pool.filter((s) => s.category === opts.category);
  }

  const target = opts.count ?? pool.length;
  if (target >= pool.length) return [...pool];

  const rng = mulberry32(opts.seed ?? 42);
  const indices = pool.map((_, i) => i);
  // Fisher-Yates shuffle partial
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  return indices.slice(0, target).map((i) => pool[i]);
}

export function buildScenarioSet(opts: {
  golden: CoachEvalScenario[];
  count?: number;
  sample?: number;
  seed?: number;
  category?: CoachEvalScenario['category'];
  goldenOnly?: boolean;
  includeGolden?: boolean;
}): CoachEvalScenario[] {
  if (opts.goldenOnly) return opts.golden;

  const poolTarget = opts.count ?? 500;
  const generated = sampleGeneratedScenarios({
    count: poolTarget,
    seed: opts.seed,
    category: opts.category,
  });

  const sampleN = opts.sample ?? (opts.count ? undefined : 0);
  const picked =
    sampleN != null && sampleN > 0
      ? (() => {
          const rng = mulberry32((opts.seed ?? 42) + 1);
          const indices = generated.map((_, i) => i);
          for (let i = indices.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            [indices[i], indices[j]] = [indices[j], indices[i]];
          }
          return indices.slice(0, Math.min(sampleN, generated.length)).map((i) => generated[i]);
        })()
      : generated;

  if (opts.includeGolden === false) return picked;

  const goldenIds = new Set(opts.golden.map((s) => s.id));
  const merged = [...opts.golden, ...picked.filter((s) => !goldenIds.has(s.id))];
  return merged;
}
