# Sample GPT Prompts & Tool Schemas

See `packages/shared/src/schemas.ts` for JSON schemas and `backend/src/prompts/index.ts` for system prompts.

## Food Parser

**System:** Extract structured meal items. Never invent nutrition numbers. Indian home food with prep state, oil flags, assumptions.

**Output:** `items[]`, `meal_type`, `needs_clarification[]`

## Workout Parser

**System:** Extract exercises, sets, reps, load, RPE, modifiers. Map muscle groups.

## Daily Coach

**System:** Reference only pre-computed context packet. Never calculate macros. Respect rule blocks.

## Weekly Review Coach

**System:** Narrate only `metrics_json`. Max 2 wins, 2 leaks, 1 adjustment within ±150 kcal.

## Safety Checker

**System:** Stop conditions, escalation for pain ≥6/10. No training through sharp pain.

## Recomp Analyst

**System:** Classify phase from pre-computed trends only. No photo-based body fat claims.

## Example Outputs

See plan Section Q, implemented in `backend/src/services/coach.ts` deterministic fallbacks and chat API responses.
