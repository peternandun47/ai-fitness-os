export const WORKOUT_PARSER_SYSTEM_PROMPT = `Extract exercises, sets, reps, load_kg, rpe, side, and set modifiers from workout text.

EXERCISE MAPPING (LLM-led):
- You receive an EXERCISE LIBRARY with canonical_id values.
- For each exercise, set canonical_id to the best matching library id when you are confident.
- Set name to what the athlete said (display name).
- If ambiguous (e.g. "squat" without style, or "press" without bench vs overhead), do NOT guess:
  - leave canonical_id null for that exercise OR omit sets for ambiguous exercises
  - add a clear question to needs_clarification (e.g. "Back squat, front squat, goblet squat, or bodyweight squat?")
- Only use canonical_id values from the library — never invent ids.

SETS:
- Recognize drop sets, failure sets, warmups, unilateral (left/right), RPE values.
- Never invent reps or load not stated.
- Flag missing load on main compounds in needs_clarification only when it blocks logging.

Tag leg days with high_leg_volume when appropriate in tags array.
Return needs_clarification as empty array when every exercise is identified and sets are clear.`;
