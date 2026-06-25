# AI Fitness OS — Architecture

## What this app is

**One coach that already has your data** — WHOOP, Strava, food diary, workouts, injuries, weight — so you never paste screenshots into ChatGPT again.

Chat is the interface. **Postgres is the source of truth.** The LLM is the reasoning layer on top.

## The model (3 layers)

```
┌─────────────────────────────────────────────────────────┐
│  COACH — LLM surfaces                                   │
│  Chat (SSE) · Today brief · Profile chat · parsers       │
│  Triage → coach stream / action extract → memory         │
└───────────────────────────┬─────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────┐
│  CONTEXT — one athlete snapshot + retrieval              │
│  buildAthleteContext() → formatters · memory · signals   │
│  Triage-selected slices (runs, nutrition week, lifts…)   │
└───────────────────────────┬─────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────┐
│  DATA — synced + logged (deterministic)                 │
│  WHOOP · Strava · meals · workouts · soreness · weight  │
│  Macros, trends, energy balance computed here — not GPT   │
└─────────────────────────────────────────────────────────┘
```

## Data layer (no LLM)

| Source | Role |
|--------|------|
| WHOOP | Recovery, sleep, strain, HRV, workouts |
| Strava | Cardio sessions, pace, distance |
| Ledger | Meals, lifts, soreness, injuries, weight |
| Math | Calorie/protein targets, deficit, weight trend, wearable dedup |

The LLM must not invent these numbers. Parsers and the food DB write facts; the coach cites them.

## Context layer (snapshot + retrieval)

**Base snapshot (always):** `buildAthleteContext()` in `backend/src/services/athlete-context.ts` — today + ~7d aggregates, memory, signals, recent chat.

**Question-specific retrieval:** `chat-context-retrieval.ts` — triage picks up to 3 slices, fetched in parallel:

| Slice | Data |
|-------|------|
| `running` | 90d runs, PRs, weekly volume |
| `nutrition_week` | 7d daily macros vs targets |
| `nutrition_month` | 30d nutrition trends |
| `training_history` | 14d lifts + cardio |
| `lift_progression` | Recent lift sessions + progression |

Slices are appended to a shared `contextBlock` under `## Retrieved context`.

| Formatter | Used by |
|-----------|---------|
| `formatAthleteContextForChat` | Base of coach + action + memory `contextBlock` |
| `formatAthleteContextCompact` | Bootstrap greeting, other compact surfaces |
| `fetchChatContextExtras` | Retrieved slices appended to `contextBlock` |

**Signals** (`recommendation-engine.ts`) are compact computed flags — readiness badge, protein pace, soreness flags. The LLM judges training from snapshot + signals.

**Memory** (`coach-memory.ts`) carries week-over-week judgment — preferences, rolling summary, open loops, weekly carry-forward. Updated every coaching turn via structured or stream-path extraction (see below).

## LLM model tiers

Configured in `backend/src/services/llm-config.ts` and `backend/.env.example`.

| Env var | Role | Default |
|---------|------|---------|
| `OPENAI_MODEL` | Base cheap model | `gpt-4o-mini` |
| `OPENAI_FAST_MODEL` | Optional fast override | → `OPENAI_MODEL` |
| `OPENAI_COACH_MODEL` | Coach voice + memory extraction | `gpt-4o` |
| `OPENAI_BRIEF_MODEL` | Today page brief | → `OPENAI_COACH_MODEL` |
| `MEAL_VALIDATION_MODEL` | Food validation (optional) | → `OPENAI_MODEL` |
| `MEAL_VALIDATION_ENABLED` | Toggle meal validation | on when API key set |

**Typical split:** mini for routing, parsing, and diary extraction; coach model for anything the athlete reads as “the coach” and for durable memory.

| Call | Model tier | File |
|------|------------|------|
| Chat triage | Fast | `chat-llm.ts` |
| Coach stream / structured coach | Coach | `chat-llm.ts` |
| Action extraction | Fast | `chat-llm.ts` |
| Memory (user + turn) | Coach | `chat-llm.ts` |
| Today brief | Brief (→ coach) | `today-insights-llm.ts` |
| Chat greeting | Fast | `chat-greeting-llm.ts` |
| Food estimate / validate | Base / validation | `food-llm-*.ts` |
| Workout / soreness parsers | Base | `workout-parser.ts`, `soreness-parser.ts` |

## Coach layer — main chat pipeline

Entry: `chat-orchestrator.ts` + `chat-llm.ts`.

```
User message
    ↓
① Triage (fast LLM) — plan: coach | actions | both + context_slices[]
    ↓
② buildAthleteContext() + fetchChatContextExtras() → contextBlock
    ↓
③ Parallel execution by plan:
     coach  → streamCoachText (coach model, SSE tokens)
     actions → callActionLlm (fast model, same contextBlock)
     both   → stream + action in parallel
    ↓
④ Memory (coach model):
     - extractMemoryFromUserTurn — starts with coach stream
     - extractMemoryUpdates — after coach text completes
     → merge + dedupe → applyMemoryUpdates
    ↓
⑤ SSE to client: token · meta · done
```

**Non-stream fallback** (`POST /chat`): same triage and context; `runChatLlmPipeline` uses `callCoachLlm` (structured JSON with inline `memory_updates`) instead of stream + dual memory extract.

### Endpoints

| Endpoint | Behavior |
|----------|----------|
| `POST /chat/stream` | Primary — SSE tokens + metadata (activity chips) |
| `POST /chat` | Non-streaming fallback (tests, legacy clients) |
| `GET /chat/bootstrap` | History + LLM greeting (cached 30 min) + suggestions |
| `POST /profile/chat/stream` | Profile coach — SSE, coach-only, profile context prefix |
| `POST /profile/chat` | Profile coach — non-streaming fallback |

Web main chat, web profile chat, and mobile coach tab all use the SSE paths.

### Action contract

```
User describes food     → action LLM sets log_meal → ledger
User describes workout  → action LLM sets log_workout → ledger
Coaching questions      → coach stream only (no diary fields)
Hybrid                  → coach stream + action extract in parallel
```

Activity confirmations appear as UI chips — not prepended to coach prose.

### Profile chat

`profile-chat-context.ts` builds a profile prefix (goals, targets, schedule) + athlete memory. No triage, no slice retrieval, no diary actions — coach stream + dual memory only.

### Other coach surfaces

| Surface | Implementation | Model |
|---------|----------------|-------|
| **Today brief** | `today-insights-llm.ts` — fingerprint cache | Brief → coach |
| **Greeting** | `chat-greeting-llm.ts` — 30 min cache | Fast |
| **Weekly review** | `weekly-review.ts` — triggered via action LLM | Deterministic metrics + narrative |

## Memory on the stream path

Streaming cannot return inline `memory_updates` from the coach call (plain-text stream). Memory is handled by two **coach-model** structured extractions:

1. **User turn** — starts when coach streaming begins; captures constraints the athlete states directly (e.g. “only train mornings”).
2. **Full turn** — after stream ends; user message + coach reply + `contextBlock` + existing memory.

Results are merged and deduped (`mergeMemoryUpdateArrays`) before `applyMemoryUpdates`.

**Actions-only** turns still run user-turn memory extraction so durable facts in log messages are not lost.

## Readiness badge (UI only)

`push` / `cap` / `recover` from `recommendation-engine.ts` — shown on Today hero, included in signals. The LLM uses WHOOP, soreness, injuries, and schedule to coach; the badge is a hint, not a script.

## Integrations

| Source | Flow |
|--------|------|
| WHOOP / Strava | OAuth sync → `wearable_daily_metrics` → dedup → snapshot narratives |
| Chat | Action LLM → food/workout parsers → ledger |
| Manual | Weight, soreness, injuries → ledger |

All flow into `buildAthleteContext()` — the same facts every coach surface sees.

## API spend (typical)

| Turn type | LLM calls (approx.) |
|-----------|---------------------|
| Pure coaching | 1 triage + 1 coach stream + 2 memory |
| Pure log | 1 triage + 1 action + 1 user memory |
| Hybrid (log + coach) | 1 triage + 1 stream + 1 action (parallel) + 2 memory |

Today brief and greeting are cached (~30 min TTL). Triage and context fetch run before the first streamed token.

## Key files

| Area | Files |
|------|-------|
| Orchestration | `backend/src/services/chat-orchestrator.ts` |
| LLM pipeline | `backend/src/services/chat-llm.ts` |
| Context retrieval | `backend/src/services/chat-context-retrieval.ts` |
| Athlete snapshot | `backend/src/services/athlete-context.ts` |
| Memory store | `backend/src/services/coach-memory.ts` |
| Profile chat context | `backend/src/services/profile-chat-context.ts` |
| Prompts | `backend/src/prompts/chat-*.ts`, `coach-voice.ts` |
| Schemas | `packages/shared/src/schemas.ts` |
| Web chat UI | `web/src/pages/Chat.tsx`, `web/src/lib/api.ts` |
| Profile chat UI | `web/src/components/ProfileChatPanel.tsx` |
| Mobile chat | `mobile/app/(tabs)/chat.tsx`, `mobile/lib/api.ts` |
