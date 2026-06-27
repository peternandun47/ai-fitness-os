import { describe, expect, it } from 'vitest';
import { parseDayTotalsFromMessage } from '../services/day-total-parse';
import { tryParseManualBurnFromMessage } from '@ai-fitness-os/shared';

describe('day-total-parse', () => {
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
