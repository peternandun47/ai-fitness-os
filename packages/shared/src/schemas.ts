export const FOOD_PARSER_SCHEMA = {
  name: 'food_parse_result',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            quantity: { type: 'number' },
            unit: { type: 'string' },
            prep_state: { type: ['string', 'null'], enum: ['raw', 'cooked', null] },
            cooking_method: { type: ['string', 'null'] },
            oil_mentioned: { type: 'boolean' },
            confidence: { type: 'number' },
            assumptions: { type: 'array', items: { type: 'string' } },
          },
          required: ['name', 'quantity', 'unit', 'confidence', 'assumptions'],
          additionalProperties: false,
        },
      },
      meal_type: { type: ['string', 'null'], enum: ['breakfast', 'lunch', 'dinner', 'snack', null] },
      needs_clarification: { type: 'array', items: { type: 'string' } },
    },
    required: ['items', 'needs_clarification'],
    additionalProperties: false,
  },
};

export const WORKOUT_PARSER_SCHEMA = {
  name: 'workout_parse_result',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      exercises: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            canonical_id: { type: ['string', 'null'] },
            muscle_groups: { type: 'array', items: { type: 'string' } },
            sets: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  reps: { type: ['number', 'null'] },
                  load_kg: { type: ['number', 'null'] },
                  rpe: { type: ['number', 'null'] },
                  is_warmup: { type: 'boolean' },
                  is_failure: { type: 'boolean' },
                  is_drop_set: { type: 'boolean' },
                  side: { type: ['string', 'null'], enum: ['left', 'right', 'both', null] },
                },
                required: ['reps', 'load_kg', 'rpe', 'is_warmup', 'is_failure', 'is_drop_set', 'side'],
                additionalProperties: false,
              },
            },
            notes: { type: ['string', 'null'] },
          },
          required: ['name', 'sets', 'muscle_groups'],
          additionalProperties: false,
        },
      },
      workout_type: { type: ['string', 'null'], enum: ['lift', 'cardio', 'sport', 'walk', null] },
      tags: { type: 'array', items: { type: 'string' } },
      needs_clarification: { type: 'array', items: { type: 'string' } },
    },
    required: ['exercises', 'needs_clarification'],
    additionalProperties: false,
  },
};

export const COACH_OUTPUT_SCHEMA = {
  name: 'coach_recommendation',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      response_type: { type: 'string' },
      headline: { type: 'string' },
      recommendation: { type: 'object', additionalProperties: true },
      rationale_bullets: { type: 'array', items: { type: 'string' } },
      tradeoffs: { type: 'array', items: { type: 'string' } },
      stop_conditions: { type: 'array', items: { type: 'string' } },
      nutrition_note: { type: ['string', 'null'] },
      follow_up_questions: { type: 'array', items: { type: 'string' } },
      numbers_cited: { type: 'array', items: { type: 'string' } },
      confidence: { type: 'number' },
      memory_updates: {
        type: 'array',
        maxItems: 6,
        items: {
          type: 'object',
          properties: {
            store: {
              type: 'string',
              enum: [
                'rolling_summary',
                'goal_notes',
                'preference',
                'weekly_carry_forward',
                'open_loop',
                'daily_note',
                'illness_flag',
              ],
            },
            action: { type: 'string', enum: ['set', 'append', 'resolve'] },
            key: { type: ['string', 'null'] },
            value: { type: 'string' },
          },
          required: ['store', 'action', 'key', 'value'],
          additionalProperties: false,
        },
      },
    },
    required: [
      'response_type',
      'headline',
      'recommendation',
      'rationale_bullets',
      'tradeoffs',
      'stop_conditions',
      'follow_up_questions',
      'numbers_cited',
      'confidence',
      'memory_updates',
    ],
    additionalProperties: false,
  },
};

export const WEEKLY_REVIEW_SCHEMA = {
  name: 'weekly_review_output',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      wins: { type: 'array', items: { type: 'string' }, maxItems: 2 },
      leaks: { type: 'array', items: { type: 'string' }, maxItems: 2 },
      adjustment: { type: 'string' },
      proposed_calorie_change: { type: 'number' },
      summary: { type: 'string' },
      numbers_cited: { type: 'array', items: { type: 'string' } },
    },
    required: ['wins', 'leaks', 'adjustment', 'proposed_calorie_change', 'summary', 'numbers_cited'],
    additionalProperties: false,
  },
};

export const TODAY_INSIGHTS_SCHEMA = {
  name: 'today_insights',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      headline: { type: 'string' },
      priority_action: { type: 'string' },
      sections: {
        type: 'array',
        maxItems: 4,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            bullets: { type: 'array', items: { type: 'string' }, maxItems: 3 },
          },
          required: ['title', 'summary', 'bullets'],
          additionalProperties: false,
        },
      },
      numbers_cited: { type: 'array', items: { type: 'string' } },
    },
    required: ['headline', 'priority_action', 'sections', 'numbers_cited'],
    additionalProperties: false,
  },
};
