# AI Fitness OS — Architecture (simplified)

## What this app is

**One coach that already has your data** — WHOOP, Strava, food diary, workouts, injuries, weight — so you never paste screenshots into ChatGPT again.

Chat is the interface. **Postgres is the source of truth.** The LLM is the reasoning layer on top.

## The model (3 layers)

```
┌─────────────────────────────────────────────────────────┐
│  CHAT — one coach, any topic                            │
│  Single LLM turn: read context → decide → act → reply   │
└───────────────────────────┬─────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────┐
│  DATA — synced + logged (deterministic)                   │
│  WHOOP · Strava · meals · workouts · soreness · weight    │
│  Macros, trends, energy balance computed here — not GPT   │
└───────────────────────────┬─────────────────────────────┘
                            │
┌───────────────────────────▼─────────────────────────────┐
│  SAFETY — rules engine (deterministic)                    │
│  Injury blocks, recovery gates — fed to LLM as facts      │
│  LLM must respect; never overrides hard blocks            │
└─────────────────────────────────────────────────────────┘
```

## What we removed from the hot path

- ~~Intent router LLM + regex maze~~ (10 intent branches per message)
- ~~Separate `open_chat` vs `daily_plan` vs `rules narrator` coaches~~
- ~~Coach estimate tables that don't save to the diary~~
- ~~Token-starved compact context~~ (early product: **full athlete context** per turn)

## One chat turn

1. **Build athlete context** — WHOOP day, Strava cardio, today's food, workouts, rules verdict, recommendations, memory, recent chat.
2. **One LLM call** — returns:
   - `coach_message` — what the athlete reads (films, mental health, training, all of it)
   - `log_food` / `log_workout` / `log_soreness` — optional text to parse and save (null if not logging)
   - `memory_updates` — durable preferences, goals, life context
3. **Execute actions** — food/workout parsers write to ledger; macros come from DB, not the model.
4. **Reply** — coach prose + verified log lines (real kcal/protein from diary).

## What stays deterministic (on purpose)

| Concern | Why not GPT |
|--------|-------------|
| Meal calories/protein | Indian food DB + ranges; no hallucinated macros |
| Injury / recovery blocks | Safety cannot be probabilistic |
| Weight trends, deficit math | Must match ledger exactly |
| Weekly review metrics | Pre-aggregated before narrative |

The LLM **interprets** these facts; it does not invent them.

## API spend (early product)

Prefer **one rich coach call per message** over many cheap brittle rules.

Typical message: 1× chat agent (+ food/workout parser only when logging).

Optimize later with caching (today brief, athlete context), not by splitting into a rules chatbot.

## Training posture (one verdict per day)

Before workout/cardio/recovery copy is generated, the app picks **one** posture:

| Posture | When |
|---------|------|
| `rest_only` | Illness, acute pain (rules engine) |
| `rest_day` | Scheduled rest on calendar — **WHOOP green does not override** |
| `easy_day` | WHOOP red, poor recovery band, or strain ≥17 |
| `train_capped` | Yellow WHOOP, soreness caps, soft limits |
| `train` | Training day with green recovery |

The coach LLM must not contradict posture (e.g. no moderate runs on `rest_day`).

## Integrations

| Source | Role |
|--------|------|
| WHOOP | Recovery, sleep, strain, HRV |
| Strava | Cardio sessions, pace, distance |
| Chat / Food tab | Meal logging (LLM parse → ledger) |
| Chat / Workout tab | Session logging |
| Manual | Weight, soreness, injuries |

All flow into `buildAthleteContext()` — the same packet the coach sees every turn.
