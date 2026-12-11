import { describe, expect, it } from 'vitest';
import { parseDayTotalsFromMessage, parseExplicitDayReplacement } from '../services/day-total-parse';
import { tryParseManualBurnFromMessage } from '@apex/shared';

describe('day-total-parse', () => {
  it('recognizes an explicit diary replacement and preserves the requested totals', () => {
    expect(parseExplicitDayReplacement(
      'Replace all the meals in my food diary for today with a daily total of 1800 kcal, 140 g protein, 175 g carbs, 60 g fat and 24 g fiber.'
    )).toEqual({ calories_kcal: 1800, protein_g: 140, carbs_g: 175, fat_g: 60, fiber_g: 24 });
    expect(parseExplicitDayReplacement('Would you replace my meals with a daily total of 1800 kcal and 140 g protein?')).toBeNull();
    expect(parseExplicitDayReplacement('Replace my diary with a daily total of 0 kcal and 140 g protein.')).toBeNull();
  });
  it('parses day macro paste', () => {
    const t = parseDayTotalsFromMessage('~2000 kcal ~155g protein ~180g carbs ~65g fat — day total so far');
    expect(t?.calories_kcal).toBe(2000);
    expect(t?.protein_g).toBe(155);
    expect(t?.carbs_g).toBe(180);
    expect(t?.fat_g).toBe(65);
  });

  it('parses ranges with fiber', () => {
    const t = parseDayTotalsFromMessage(
      "~1800–1900 kcal ~170 g protein ~110–120 g carbs ~78–85 g fat ~22 g fiber Today's day"
    );
    expect(t?.calories_kcal).toBe(1850);
    expect(t?.protein_g).toBe(170);
    expect(t?.fiber_g).toBe(22);
  });
});

describe('manual burn parse guard', () => {
  it('does not treat kcal left as activity burn', () => {
    expect(
      tryParseManualBurnFromMessage('I am on a cut — can I fit a small dessert tonight? I have about 400 kcal left.')
    ).toBeNull();
  });
});
