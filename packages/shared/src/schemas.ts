export const MEAL_ESTIMATE_SCHEMA = {
  name: 'meal_estimate',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      description: {
        type: 'string',
        description: 'Clean summary of what was eaten.',
      },
      meal_type: {
        type: ['string', 'null'],
        enum: ['breakfast', 'lunch', 'dinner', 'snack', null],
      },
      calories_kcal: { type: 'number' },
      protein_g: { type: 'number' },
      carbs_g: { type: 'number' },
      fat_g: { type: 'number' },
      confidence: { type: 'number' },
      assumptions: { type: 'array', items: { type: 'string' } },
      needs_clarification: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'description',
      'meal_type',
      'calories_kcal',
      'protein_g',
      'carbs_g',
      'fat_g',
      'confidence',
      'assumptions',
      'needs_clarification',
    ],
    additionalProperties: false,
  },
};

export const MEAL_VALIDATE_SCHEMA = {
  name: 'meal_validate',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      plausible: {
        type: 'boolean',
        description: 'True if proposed macros are reasonable for the described food and portions.',
      },
      calories_kcal: { type: 'number' },
      protein_g: { type: 'number' },
      carbs_g: { type: 'number' },
      fat_g: { type: 'number' },
      confidence: { type: 'number', description: '0.4–0.95 after review.' },
      issues: {
        type: 'array',
        items: { type: 'string' },
        description: 'Short notes on what was wrong or uncertain (empty if fine).',
      },
      adjusted: {
        type: 'boolean',
        description: 'True if you changed any macro from the proposal.',
      },
    },
    required: ['plausible', 'calories_kcal', 'protein_g', 'carbs_g', 'fat_g', 'confidence', 'issues', 'adjusted'],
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
          required: ['name', 'canonical_id', 'muscle_groups', 'sets', 'notes'],
          additionalProperties: false,
        },
      },
      workout_type: { type: ['string', 'null'], enum: ['lift', 'cardio', 'sport', 'walk', null] },
      tags: { type: 'array', items: { type: 'string' } },
      needs_clarification: { type: 'array', items: { type: 'string' } },
    },
    required: ['exercises', 'workout_type', 'tags', 'needs_clarification'],
    additionalProperties: false,
  },
};

export const SORENESS_PARSER_SCHEMA = {
  name: 'soreness_parse_result',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      entries: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            muscle_group: { type: 'string' },
            score: { type: 'number' },
            pain_vs_soreness: { type: 'string', enum: ['sore', 'pain'] },
          },
          required: ['muscle_group', 'score', 'pain_vs_soreness'],
          additionalProperties: false,
        },
      },
      needs_clarification: { type: 'array', items: { type: 'string' } },
    },
    required: ['entries', 'needs_clarification'],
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
      coach_message: {
        type: 'string',
        description:
          'What the athlete reads in chat: natural coaching voice, depth matched to the question — thorough when needed, concise when not. No section headers or bullet lists unless they asked.',
      },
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
      'coach_message',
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

export const OPEN_CHAT_OUTPUT_SCHEMA = {
  name: 'open_chat_response',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      coach_message: {
        type: 'string',
        description:
          'Natural conversational reply — depth matched to the question; as long as needed to explain well, no filler. No headers or bullet lists unless they asked.',
      },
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
    required: ['coach_message', 'memory_updates'],
    additionalProperties: false,
  },
};

export const CHAT_GREETING_SCHEMA = {
  name: 'chat_greeting',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      greeting: {
        type: 'string',
        description:
          '2–3 natural sentences welcoming the athlete to chat. Cite recovery/nutrition numbers from context. Conversational, not a stat dump.',
      },
    },
    required: ['greeting'],
    additionalProperties: false,
  },
};

const memoryUpdateItemSchema = {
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
};

/** Post-stream memory extraction after plain-text coach reply. */
export const CHAT_MEMORY_EXTRACT_SCHEMA = {
  name: 'chat_memory_extract',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      memory_updates: {
        type: 'array',
        maxItems: 6,
        items: memoryUpdateItemSchema,
      },
    },
    required: ['memory_updates'],
    additionalProperties: false,
  },
};

/** Fast routing — which LLM calls to run this turn. */
export const CHAT_TRIAGE_SCHEMA = {
  name: 'chat_triage',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      plan: {
        type: 'string',
        enum: ['coach', 'actions', 'both'],
        description:
          'coach = advice/questions only, no diary changes. actions = logging/review/approve only. both = logging AND coaching in the same message.',
      },
      context_slices: {
        type: 'array',
        maxItems: 5,
        items: {
          type: 'string',
          enum: [
            'running',
            'nutrition_week',
            'nutrition_month',
            'training_history',
            'lift_progression',
            'exercise_history',
            'training_day',
          ],
        },
        description:
          'Extra data to fetch for this question. training_day = exact exercises/sets for a specific date (requires training_date). exercise_history = per-lift set history (requires exercise_query). training_history = 14d day summaries. lift_progression = recent strength days with exact sets.',
      },
      exercise_query: {
        type: ['string', 'null'],
        description:
          'When the user names a specific lift (leg press, squat, bench press, etc.), the exercise phrase exactly as they said it. Null when no specific lift is named.',
      },
      training_date: {
        type: ['string', 'null'],
        description:
          'When the user asks about a specific training day, ISO date YYYY-MM-DD in athlete local time. Resolve "last Friday", "yesterday", etc. using athlete local date (today) given in the message. Null when no specific day is asked.',
      },
    },
    required: ['plan', 'context_slices', 'exercise_query', 'training_date'],
    additionalProperties: false,
  },
};

export const CHAT_AGENT_SCHEMA = {
  name: 'chat_agent_turn',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      coach_message: {
        type: 'string',
        description:
          'Natural reply the athlete reads. Match depth to the question — explain fully when warranted. No markdown tables for meal macros.',
      },
      log_meal: {
        type: ['object', 'null'],
        description:
          'REQUIRED to log food: macro estimate for one meal. Maps to meals table. Null when not logging food, clearing day, or setting day total.',
        properties: {
          description: {
            type: 'string',
            description: 'What they ate (plain language). Stored as raw_input_text.',
          },
          meal_type: {
            type: ['string', 'null'],
            enum: ['breakfast', 'lunch', 'dinner', 'snack', null],
            description: 'Meal slot; null → lunch.',
          },
          calories_kcal: { type: 'number', description: 'Best estimate kcal → calories_best.' },
          protein_g: { type: 'number', description: 'Protein grams → protein_best.' },
          carbs_g: { type: ['number', 'null'], description: 'Carbs grams → carbs_best.' },
          fat_g: { type: ['number', 'null'], description: 'Fat grams → fat_best.' },
          confidence: {
            type: ['number', 'null'],
            description: '0.5–0.95 estimate confidence; null → 0.78.',
          },
        },
        required: ['description', 'meal_type', 'calories_kcal', 'protein_g', 'carbs_g', 'fat_g', 'confidence'],
        additionalProperties: false,
      },
      log_workout: {
        type: ['object', 'null'],
        description:
          'Structured workout to save. Null when not logging a session. Chat agent must extract exercises/sets — do not pass raw text.',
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
              required: ['name', 'canonical_id', 'muscle_groups', 'sets', 'notes'],
              additionalProperties: false,
            },
          },
          workout_type: { type: ['string', 'null'], enum: ['lift', 'cardio', 'sport', 'walk', null] },
          tags: { type: 'array', items: { type: 'string' } },
          needs_clarification: { type: 'array', items: { type: 'string' } },
          duration_min: { type: ['number', 'null'] },
          raw_summary: { type: ['string', 'null'], description: 'Short echo of what they did for raw_input_text.' },
        },
        required: ['exercises', 'workout_type', 'tags', 'needs_clarification', 'duration_min', 'raw_summary'],
        additionalProperties: false,
      },
      log_soreness: {
        type: ['object', 'null'],
        description: 'Structured soreness entries to save. Null when not logging soreness.',
        properties: {
          entries: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                muscle_group: { type: 'string' },
                score: { type: 'number' },
                pain_vs_soreness: { type: 'string', enum: ['sore', 'pain'] },
              },
              required: ['muscle_group', 'score', 'pain_vs_soreness'],
              additionalProperties: false,
            },
          },
          needs_clarification: { type: 'array', items: { type: 'string' } },
        },
        required: ['entries', 'needs_clarification'],
        additionalProperties: false,
      },
      injury_update: {
        type: ['object', 'null'],
        description: 'Injury status change to persist. Null when not updating injuries.',
        properties: {
          body_area: { type: 'string', description: 'e.g. shoulder, knee, achilles, lower_back' },
          status: { type: 'string', enum: ['active', 'monitor', 'resolved'] },
          description: { type: 'string' },
        },
        required: ['body_area', 'status', 'description'],
        additionalProperties: false,
      },
      request_weekly_review: {
        type: 'boolean',
        description: 'True when athlete asks for week recap / weekly review / how the week went.',
      },
      approve_weekly_review: {
        type: 'boolean',
        description: 'True when athlete approves pending weekly calorie adjustment.',
      },
      apply_macro_day_total: {
        type: 'boolean',
        description:
          'True when athlete wants macro totals saved as today\'s diary day-total. Includes first-time requests AND follow-up confirmations. False for check-in only. Use clear_day_meals instead for empty day.',
      },
      clear_day_meals: {
        type: 'boolean',
        description:
          'True when athlete ate nothing today, wants today\'s food diary wiped, undo mistaken logs, or start fresh with 0 kcal. Deletes all meals for today — do not set log_meal or apply_macro_day_total.',
      },
      macro_day_totals: {
        type: ['object', 'null'],
        description:
          'Required when apply_macro_day_total is true. Midpoint kcal/macros to write — from this message or recent chat. Null when apply_macro_day_total is false.',
        properties: {
          calories_kcal: { type: 'number' },
          protein_g: { type: 'number' },
          carbs_g: { type: ['number', 'null'] },
          fat_g: { type: ['number', 'null'] },
        },
        required: ['calories_kcal', 'protein_g', 'carbs_g', 'fat_g'],
        additionalProperties: false,
      },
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
      'coach_message',
      'log_meal',
      'log_workout',
      'log_soreness',
      'injury_update',
      'request_weekly_review',
      'approve_weekly_review',
      'apply_macro_day_total',
      'clear_day_meals',
      'macro_day_totals',
      'memory_updates',
    ],
    additionalProperties: false,
  },
};

/** Structured logging / diary actions — no memory; used with fast model. */
export const CHAT_ACTION_SCHEMA = {
  name: 'chat_action_turn',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      coach_message: {
        type: 'string',
        description:
          'Brief acknowledgment for pure log turns (1 sentence). Empty string when a separate coach call handles the reply.',
      },
      log_meal: {
        type: ['object', 'null'],
        description:
          'REQUIRED to log food: macro estimate for one meal. Maps to meals table. Null when not logging food, clearing day, or setting day total.',
        properties: {
          description: {
            type: 'string',
            description: 'What they ate (plain language). Stored as raw_input_text.',
          },
          meal_type: {
            type: ['string', 'null'],
            enum: ['breakfast', 'lunch', 'dinner', 'snack', null],
            description: 'Meal slot; null → lunch.',
          },
          calories_kcal: { type: 'number', description: 'Best estimate kcal → calories_best.' },
          protein_g: { type: 'number', description: 'Protein grams → protein_best.' },
          carbs_g: { type: ['number', 'null'], description: 'Carbs grams → carbs_best.' },
          fat_g: { type: ['number', 'null'], description: 'Fat grams → fat_best.' },
          confidence: {
            type: ['number', 'null'],
            description: '0.5–0.95 estimate confidence; null → 0.78.',
          },
        },
        required: ['description', 'meal_type', 'calories_kcal', 'protein_g', 'carbs_g', 'fat_g', 'confidence'],
        additionalProperties: false,
      },
      log_workout: {
        type: ['object', 'null'],
        description:
          'Structured workout to save. Null when not logging a session. Chat agent must extract exercises/sets — do not pass raw text.',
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
              required: ['name', 'canonical_id', 'muscle_groups', 'sets', 'notes'],
              additionalProperties: false,
            },
          },
          workout_type: { type: ['string', 'null'], enum: ['lift', 'cardio', 'sport', 'walk', null] },
          tags: { type: 'array', items: { type: 'string' } },
          needs_clarification: { type: 'array', items: { type: 'string' } },
          duration_min: { type: ['number', 'null'] },
          raw_summary: { type: ['string', 'null'], description: 'Short echo of what they did for raw_input_text.' },
        },
        required: ['exercises', 'workout_type', 'tags', 'needs_clarification', 'duration_min', 'raw_summary'],
        additionalProperties: false,
      },
      log_soreness: {
        type: ['object', 'null'],
        description: 'Structured soreness entries to save. Null when not logging soreness.',
        properties: {
          entries: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                muscle_group: { type: 'string' },
                score: { type: 'number' },
                pain_vs_soreness: { type: 'string', enum: ['sore', 'pain'] },
              },
              required: ['muscle_group', 'score', 'pain_vs_soreness'],
              additionalProperties: false,
            },
          },
          needs_clarification: { type: 'array', items: { type: 'string' } },
        },
        required: ['entries', 'needs_clarification'],
        additionalProperties: false,
      },
      injury_update: {
        type: ['object', 'null'],
        description: 'Injury status change to persist. Null when not updating injuries.',
        properties: {
          body_area: { type: 'string', description: 'e.g. shoulder, knee, achilles, lower_back' },
          status: { type: 'string', enum: ['active', 'monitor', 'resolved'] },
          description: { type: 'string' },
        },
        required: ['body_area', 'status', 'description'],
        additionalProperties: false,
      },
      request_weekly_review: {
        type: 'boolean',
        description: 'True when athlete asks for week recap / weekly review / how the week went.',
      },
      approve_weekly_review: {
        type: 'boolean',
        description: 'True when athlete approves pending weekly calorie adjustment.',
      },
      apply_macro_day_total: {
        type: 'boolean',
        description:
          'True when athlete wants macro totals saved as today\'s diary day-total. Includes first-time requests AND follow-up confirmations. False for check-in only. Use clear_day_meals instead for empty day.',
      },
      clear_day_meals: {
        type: 'boolean',
        description:
          'True when athlete ate nothing today, wants today\'s food diary wiped, undo mistaken logs, or start fresh with 0 kcal. Deletes all meals for today — do not set log_meal or apply_macro_day_total.',
      },
      macro_day_totals: {
        type: ['object', 'null'],
        description:
          'Required when apply_macro_day_total is true. Midpoint kcal/macros + fiber_g when athlete states it. Pull other fields from recent chat if correcting one macro. Null when apply_macro_day_total is false.',
        properties: {
          calories_kcal: { type: 'number' },
          protein_g: { type: 'number' },
          carbs_g: { type: ['number', 'null'] },
          fat_g: { type: ['number', 'null'] },
          fiber_g: { type: ['number', 'null'] },
        },
        required: ['calories_kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g'],
        additionalProperties: false,
      },
      update_day_fiber_g: {
        type: ['number', 'null'],
        description:
          'When athlete corrects only today\'s logged fiber (e.g. "fix fiber to 22g", "table shows wrong fiber") — set this number and leave apply_macro_day_total false. Null otherwise.',
      },
      dedupe_meal_type: {
        type: ['string', 'null'],
        enum: ['breakfast', 'lunch', 'dinner', 'snack', null],
        description:
          'When athlete says a meal was logged twice/duplicated — set the meal slot to remove extras (keeps the most complete entry). Null otherwise.',
      },
      log_manual_burn: {
        type: ['object', 'null'],
        description:
          'Estimated activity calories burned (NOT food eaten). Use when athlete asks to add/log burn from training without WHOOP, e.g. strength training ~100 kcal. Never use for food diary or macro day totals.',
        properties: {
          calories_kcal: { type: 'number', description: 'Estimated kcal burned from the activity.' },
          activity_label: { type: 'string', description: 'e.g. Strength training, Walk, Cardio.' },
          duration_min: { type: ['number', 'null'] },
        },
        required: ['calories_kcal', 'activity_label', 'duration_min'],
        additionalProperties: false,
      },
    },
    required: [
      'coach_message',
      'log_meal',
      'log_workout',
      'log_soreness',
      'injury_update',
      'request_weekly_review',
      'approve_weekly_review',
      'apply_macro_day_total',
      'clear_day_meals',
      'macro_day_totals',
      'update_day_fiber_g',
      'dedupe_meal_type',
      'log_manual_burn',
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
      hero_summary: { type: 'string' },
      priority_action: { type: 'string' },
      sections: {
        type: 'array',
        maxItems: 5,
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            summary: { type: 'string' },
            bullets: { type: 'array', items: { type: 'string' }, maxItems: 4 },
          },
          required: ['title', 'summary', 'bullets'],
          additionalProperties: false,
        },
      },
      numbers_cited: { type: 'array', items: { type: 'string' } },
    },
    required: ['headline', 'hero_summary', 'priority_action', 'sections', 'numbers_cited'],
    additionalProperties: false,
  },
};

export const CHAT_INTENT_SCHEMA = {
  name: 'chat_intent',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      intent: {
        type: 'string',
        enum: [
          'food_log',
          'workout_log',
          'soreness_log',
          'nutrition_status',
          'activity_clearance',
          'injury_update',
          'weekly_review',
          'weekly_review_approve',
          'meal_rescue',
          'daily_plan',
          'open_chat',
        ],
      },
      activity: { type: ['string', 'null'] },
    },
    required: ['intent'],
    additionalProperties: false,
  },
};
