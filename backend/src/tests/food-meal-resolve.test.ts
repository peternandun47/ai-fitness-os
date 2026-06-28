import { describe, expect, it } from 'vitest';
import {
  composeMealLogThreadText,
  inferDuplicateMealIntent,
  inferMealLogFollowUp,
  isMealClarificationPending,
} from '../services/meal-log-thread';
import type { ChatMessageRow } from '../services/ui-context';
import { mergeEstimateIntoPayload } from '../services/food-meal-resolve';

describe('meal-log-thread', () => {
  it('detects pending clarification from coach metadata', () => {
    const history: ChatMessageRow[] = [
      { id: '1', role: 'user', content: 'Dinner: 200g pan fried fish and 2 aloo tikki', createdAt: '' },
      {
        id: '2',
        role: 'assistant',
        content: 'What size were the aloo tikkis?',
        createdAt: '',
        metadata: { mealClarification: true },
      },
    ];
    expect(isMealClarificationPending(history)).toBe(true);
    expect(inferMealLogFollowUp('100 gm each', history)?.threadText).toContain('200g pan fried fish');
    expect(inferMealLogFollowUp('100 gm each', history)?.threadText).toContain('100 gm each');
  });

  it('infers duplicate dinner from complaint', () => {
    const intent = inferDuplicateMealIntent('i think you duplicated dinner', []);
    expect(intent?.mealType).toBe('dinner');
  });

  it('composeMealLogThreadText merges follow-up answers', () => {
    const history: ChatMessageRow[] = [
      { id: '1', role: 'user', content: 'Dinner: 200g pan fried fish and 2 aloo tikki', createdAt: '' },
      {
        id: '2',
        role: 'assistant',
        content: 'What size were the aloo tikkis?',
        createdAt: '',
        metadata: { mealClarification: true },
      },
      { id: '3', role: 'user', content: '100 gm each', createdAt: '' },
    ];
    const text = composeMealLogThreadText(history, '2');
    expect(text).toContain('200g pan fried fish');
    expect(text).toContain('100 gm each');
    expect(text).toContain('2');
  });
});

describe('food-meal-resolve', () => {
  it('mergeEstimateIntoPayload replaces action macros with estimate', () => {
    const merged = mergeEstimateIntoPayload(
      {
        description: 'dinner',
        meal_type: 'dinner',
        calories_kcal: 480,
        protein_g: 40,
        carbs_g: 20,
        fat_g: 15,
        confidence: 0.8,
      },
      {
        description: '200g pan fried fish and 2 aloo tikki (100g each)',
        mealType: 'dinner',
        caloriesKcal: 680,
        proteinG: 45,
        carbsG: 35,
        fatG: 32,
        confidence: 0.72,
        assumptions: ['Assumed medium pan oil', '100g tikki each'],
        needsClarification: [],
      }
    );
    expect(merged.calories_kcal).toBe(680);
    expect(merged.description).toContain('pan fried fish');
  });
});
