import { parseMacroDayTotalsPayload, type MacroDayTotalsPayload } from '@apex/shared';
import { parseFiberGFromText } from '../services/chat-correction-intent';

function midpoint(a: number, b?: number): number {
  if (b != null && b > a) return Math.round((a + b) / 2);
  return a;
}

function parseMacroRange(text: string, labels: string[]): number | null {
  for (const label of labels) {
    const range = new RegExp(`~?\\s*(\\d+(?:\\.\\d+)?)\\s*[–-]\\s*(\\d+(?:\\.\\d+)?)\\s*g?\\s*${label}`, 'i');
    const single = new RegExp(`~?\\s*(\\d+(?:\\.\\d+)?)\\s*g?\\s*${label}`, 'i');
    const r = text.match(range);
    if (r) return midpoint(Number(r[1]), Number(r[2]));
    const s = text.match(single);
    if (s) return Number(s[1]);
  }
  return null;
}

function parseKcal(text: string): number | null {
  const range = text.match(/~?\s*(\d+)\s*[–-]\s*(\d+)\s*kcal/i);
  if (range) return midpoint(Number(range[1]), Number(range[2]));
  const single = text.match(/~?\s*(\d+)\s*kcal/i);
  if (single) return Number(single[1]);
  return null;
}

/** Deterministic day-total parse when action LLM omits structured fields. */
export function parseDayTotalsFromMessage(text: string): MacroDayTotalsPayload | null {
  const lower = text.toLowerCase();
  const looksLikeDayTotal =
    /(?:day|daily) total|today'?s day|so far/i.test(lower) ||
    (parseKcal(text) != null && /protein/i.test(lower));

  if (!looksLikeDayTotal) return null;

  const calories_kcal = parseKcal(text);
  const protein_g = parseMacroRange(text, ['protein', 'protein_g', 'p']);
  if (calories_kcal == null || protein_g == null) return null;

  const carbs_g = parseMacroRange(text, ['carbs', 'carb', 'c']);
  const fat_g = parseMacroRange(text, ['fat', 'f']);
  const fiber_g = parseFiberGFromText(text);

  return {
    calories_kcal,
    protein_g,
    carbs_g,
    fat_g,
    fiber_g,
  };
}

export function parseExplicitDayReplacement(text: string): MacroDayTotalsPayload | null {
  if (!/^(?:please\s+)?replace\b[^.!?\r\n]*\b(?:day|daily) total\b/i.test(text.trim())) return null;
  return parseMacroDayTotalsPayload(parseDayTotalsFromMessage(text));
}

export function looksLikeDayTotalMessage(text: string): boolean {
  return parseDayTotalsFromMessage(text) != null;
}
