import { MUSCLE_GROUPS } from '@ai-fitness-os/shared';

export interface SorenessEntry {
  muscleGroup: string;
  score: number;
  painVsSoreness?: 'sore' | 'pain';
}

export interface SorenessParseResult {
  entries: SorenessEntry[];
  needsClarification: string[];
}

const ALIASES: Record<string, string> = {
  quad: 'quads',
  quads: 'quads',
  hamstring: 'hamstrings',
  hamstrings: 'hamstrings',
  hammy: 'hamstrings',
  hams: 'hamstrings',
  glute: 'glutes',
  glutes: 'glutes',
  calf: 'calves',
  calves: 'calves',
  'hip flexor': 'hip_flexors',
  'hip flexors': 'hip_flexors',
  hip_flexor: 'hip_flexors',
  hip_flexors: 'hip_flexors',
  adductor: 'adductors',
  adductors: 'adductors',
  groin: 'adductors',
  chest: 'chest',
  pec: 'chest',
  pecs: 'chest',
  back: 'back',
  lats: 'back',
  shoulder: 'shoulders',
  shoulders: 'shoulders',
  bicep: 'biceps',
  biceps: 'biceps',
  tricep: 'triceps',
  triceps: 'triceps',
  core: 'core',
  abs: 'core',
  achilles: 'achilles',
  legs: 'quads',
};

const QUALITATIVE: Array<{ pattern: RegExp; score: number }> = [
  { pattern: /\b(wrecked|destroyed|killing me|brutal|maxed)\b/, score: 9 },
  { pattern: /\b(very sore|really sore|super sore|quite bad)\b/, score: 7 },
  { pattern: /\b(pretty sore|quite sore|moderately sore|sore af)\b/, score: 6 },
  { pattern: /\b(a little sore|bit sore|slightly sore|mildly sore|little tight)\b/, score: 4 },
  { pattern: /\b(tight|stiff)\b/, score: 3 },
  { pattern: /\b(fine|ok|good|recovered)\b/, score: 1 },
];

function clampScore(n: number): number {
  return Math.max(0, Math.min(10, Math.round(n)));
}

function painFlag(text: string, start: number, end: number): 'sore' | 'pain' {
  const window = text.slice(Math.max(0, start - 30), Math.min(text.length, end + 30));
  return /\bpain\b|\bsharp\b|\bstabbing\b|\bhurt(s|ing)?\b/.test(window) ? 'pain' : 'sore';
}

function resolveMuscle(token: string): string | null {
  const key = token.toLowerCase().trim().replace(/\s+/g, ' ');
  if (MUSCLE_GROUPS.includes(key)) return key;
  return ALIASES[key] ?? null;
}

function qualitativeScore(text: string): number | null {
  for (const { pattern, score } of QUALITATIVE) {
    if (pattern.test(text)) return score;
  }
  if (/\bsore\b/.test(text)) return 5;
  return null;
}

export function parseSorenessText(text: string): SorenessParseResult {
  const lower = text.toLowerCase();
  const entries = new Map<string, SorenessEntry>();
  const needsClarification: string[] = [];

  // "achilles pain 5/10", "quad pain 7"
  const painPattern = /\b([a-z_ ]+?)\s+pain\s*(?:at|is|:|=)?\s*(\d{1,2})\s*(?:\/\s*10|out of 10)?\b/gi;
  let painMatch: RegExpExecArray | null;
  while ((painMatch = painPattern.exec(text)) !== null) {
    const muscle = resolveMuscle(painMatch[1].replace(/_/g, ' ').trim());
    const score = clampScore(parseInt(painMatch[2], 10));
    if (!muscle || score <= 0) continue;
    entries.set(muscle, {
      muscleGroup: muscle,
      score,
      painVsSoreness: 'pain',
    });
  }

  // "quads 7", "quads 7/10", "quads: 7", "quads at 7"
  const explicitPatterns = [
    /\b([a-z_ ]+?)\s*(?:at|is|are|:|=)?\s*(\d{1,2})\s*(?:\/\s*10|out of 10)?\b/gi,
    /\b(\d{1,2})\s*(?:\/\s*10|out of 10)\s*(?:on|in)?\s*([a-z_ ]+?)\b/gi,
  ];

  for (const pattern of explicitPatterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      const [, a, b] = match;
      const isScoreFirst = /^\d+$/.test(a.trim());
      const muscleToken = isScoreFirst ? b : a;
      const scoreRaw = isScoreFirst ? a : b;
      const muscle = resolveMuscle(muscleToken.replace(/_/g, ' ').trim());
      const score = clampScore(parseInt(scoreRaw, 10));
      if (!muscle || score <= 0) continue;
      entries.set(muscle, {
        muscleGroup: muscle,
        score,
        painVsSoreness: painFlag(lower, match.index, match.index + match[0].length),
      });
    }
  }

  // Named muscles with qualitative soreness nearby
  for (const mg of MUSCLE_GROUPS) {
    const label = mg.replace(/_/g, ' ');
    const re = new RegExp(`\\b${label.replace(/ /g, '[ _]')}\\b`, 'i');
    const match = re.exec(text);
    if (!match || entries.has(mg)) continue;

    const window = lower.slice(match.index, match.index + 60);
    const score = qualitativeScore(window);
    if (score != null && score > 0) {
      entries.set(mg, {
        muscleGroup: mg,
        score,
        painVsSoreness: painFlag(lower, match.index, match.index + 40),
      });
    }
  }

  // "legs are sore" -> quads, hamstrings, glutes
  if (/\blegs?\b/.test(lower) && /\b(sore|doms|tight|wrecked|pain)\b/.test(lower)) {
    const score = qualitativeScore(lower) ?? 6;
    for (const mg of ['quads', 'hamstrings', 'glutes'] as const) {
      if (!entries.has(mg)) {
        entries.set(mg, { muscleGroup: mg, score, painVsSoreness: /\bpain\b/.test(lower) ? 'pain' : 'sore' });
      }
    }
  }

  if (entries.size === 0) {
    if (/\b(sore|doms|tight|pain|ache|aching)\b/.test(lower)) {
      needsClarification.push('Which muscle groups and how sore (0-10)?');
    }
  }

  return { entries: [...entries.values()], needsClarification };
}
