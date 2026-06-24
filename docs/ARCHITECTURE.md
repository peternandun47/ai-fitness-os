# AI Fitness OS — Architecture

## What this app is

**One coach that already has your data** — WHOOP, Strava, food diary, workouts, injuries, weight — so you never paste screenshots into ChatGPT again.

Chat is the interface. **Postgres is the source of truth.** The LLM is the reasoning layer on top.

## The model (3 layers)

```
┌─────────────────────────────────────────────────────────┐
│  COACH — LLM surfaces                                   │
│  Chat · Today brief (cached) · Profile chat             │
│  Read snapshot + memory → insights + optional actions   │
└───────────────────────────┬─────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────┐
│  CONTEXT — one athlete snapshot                         │
│  buildAthleteContext() → formatAthleteSnapshotForLlm()  │
│  WHOOP/Strava narratives · nutrition · signals · memory │
└───────────────────────────┬─────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────┐
│  DATA — synced + logged (deterministic)                 │
│  WHOOP · Strava · meals · workouts · soreness · weight  │
│  Macros, trends, energy balance computed here — not GPT │
└─────────────────────────────────────────────────────────┘
```

## Data layer (no LLM)

| Source | Role |
|--------|------|
| WHOOP | Recovery, sleep, strain, HRV, workouts |
| Strava | Cardio sessions, pace, distance |
| Ledger | Meals, lifts, soreness, injuries, weight |
| Math | Calorie/protein targets, deficit, weight trend, wearable dedup |

The LLM must not invent these numbers. Parsers and food DB write facts; the coach cites them.

## Context layer (one snapshot)

**Canonical entry:** `buildAthleteContext()` in `backend/src/services/athlete-context.ts`.

Each coaching surface gets the same facts, formatted for the task:

| Formatter | Used by |
|-----------|---------|
| `formatAthleteContextForChat` | `POST /chat`, profile chat |
| `formatAthleteContextForToday` | Today brief LLM |
| `formatAthleteSnapshotForLlm(mode)` | Shared wrapper |

**Signals** (from `recommendation-engine.ts`) are compact computed flags — readiness badge, protein pace, soreness, hard-day count — not pre-written coaching paragraphs. The LLM judges training from snapshot + signals.

**Memory** (`coach-memory.ts`) carries week-over-week judgment: goals, schedule, preferences, illness — updated via `memory_updates` on chat turns.

## Coach layer (LLM)

| Surface | Implementation |
|---------|----------------|
| **Chat** | `chat-orchestrator.ts` → one turn: `coach_message` + optional `log_food` / `log_workout` / `log_soreness` + `memory_updates` |
| **Today brief** | `today-insights-llm.ts` — separate cached call, same snapshot input and coaching principles |
| **Profile chat** | `POST /profile/chat` → same unified agent with profile context prefix |

### Action contract

```
User describes food     → LLM sets log_food (plain text) → food parser → ledger
User describes workout  → LLM sets log_workout           → workout parser → ledger
Estimates / tables      → coach_message ONLY             → never diary
```

**No-API-key fallback:** `chat-fallback.ts` — `classifyIntent` + direct ledger log for obvious `lunch: ...` / `squats 4x8`.

`food-log-resolve.ts` is a safety net when the model forgets `log_food`.

## What we removed

- Intent router LLM + parallel coach stacks (`intent-router`, `open-chat`, `coaching-stack`)
- Rules narrator templates and `generateCoachResponse` dead paths
- Pre-written `todayCoaching` as mandatory LLM script (deprecated; signals + brief instead)
- `ContextPacket` builders for profile chat (removed)

## Readiness badge (UI only)

`push` / `cap` / `recover` from `recommendation-engine.ts` — shown on Today hero, included in signals. The LLM uses WHOOP, soreness, injuries, and schedule to coach; the badge is a hint, not a script.

Green WHOOP (67%+) can override a legacy `rest` day type in the DB when computing effective training day.

## Integrations

| Source | Flow |
|--------|------|
| WHOOP / Strava | OAuth sync → `wearable_daily_metrics` → dedup → snapshot narratives |
| Chat / Food tab | LLM `log_food` → food parser → `meals` |
| Chat / Workout tab | LLM `log_workout` → workout parser → `workout_logs` |
| Manual | Weight, soreness, injuries → ledger |

All flow into `buildAthleteContext()` — the same packet every coach surface sees.

## API spend (early product)

Prefer **one rich coach call per message** over many cheap brittle branches.

Typical message: 1× chat agent (+ food/workout parser only when logging). Today brief is cached (~30 min TTL).
