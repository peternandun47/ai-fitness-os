export const CHAT_MEMORY_EXTRACT_PROMPT = `Extract durable memory updates from a coach conversation turn.

Capture constraints, schedule, and goals the athlete states directly (e.g. "only train mornings", "no heavy grip for 4 weeks") — store them even if the coach reply is brief or does not repeat them.

Update rolling_summary when goals, constraints, schedule, or patterns changed.
Add preference, open_loop, or weekly_carry_forward for durable facts — not one-off meals.
Resolve open_loop when a thread is closed.
Return empty array only if nothing durable to store.`;
