# Apex

**Train · Fuel · Recover.** AI coaching, nutrition, and wearable-aware training.

A chat-first fitness OS with a structured ledger and deterministic data layer. WHOOP, Strava, meals, lifts, and injuries feed one athlete snapshot. The LLM coaches on top of real numbers, not guessed macros.

## What's new in v1.2

**Login & sessions** — Google OAuth sign-in on web, persistent sessions, and onboarding gate so new athletes land in the right flow.

**Training UI** — Weekly strength view rebuilt: logged lifts and WHOOP gym time merged cleanly, strength vs cardio split (time in Strength totals, not Activity), aligned column headers, and a wider exercise column for long lift names.

**Coach logging** — Natural-language food and workout logging through chat is much more reliable: structured diary actions, wearable session linking, and richer training-day context for the coach.

## What you get

### Web app (full product)

| Area | Features |
|------|----------|
| **Auth** | Google OAuth, session bootstrap, onboarding gate |
| **Today** | Recovery-aware brief, WHOOP readiness, energy balance, calorie burn breakdown, HR zones (Z1–3 vs Z4–5), training activity feed with expandable full detail |
| **Coach chat** | Streaming replies, history bootstrap, context-aware triage, food/workout logging via natural language |
| **Training** | Weekly strength breakdown (logged lifts + WHOOP time), day view with load hero, merged WHOOP + Strava + logged sessions, lift set detail, coach log panel, exercise history, history |
| **Running** | Strava dashboard: volume, PRs, weekly breakdown, coach insights, 30/90/180-day ranges |
| **Nutrition** | Day view with macros, meal history, LLM day insights |
| **Profile** | Targets, weight timeline, profile coach chat with durable memory |
| **Settings** | WHOOP + Strava OAuth, sync controls, integration status |

**Routes:** `/today` · `/chat` · `/food` · `/workout` · `/running` · `/profile` · `/settings` · `/progress`

### Mobile app (Expo, companion MVP)

Six tabs: Today, Chat, Food, Workout, Progress, Settings. Focused on logging and coach chat.

- Uses demo auth (`POST /auth/session` on web uses a persistent anonymous user)
- No WHOOP/Strava UI, running dashboard, or enriched activity detail yet
- See `mobile/.env.example` for `EXPO_PUBLIC_API_URL`

### Backend

Postgres is the source of truth. The LLM routes, reasons, and writes diary actions. It does not own your macro math.

- **Wearables:** WHOOP (recovery, strain, sleep, workouts, HR zones) and Strava (runs, rides, pace, distance) sync into the same snapshot
- **Dedup:** WHOOP walks excluded from cardio totals when Strava is connected; Strava/WHOOP sessions matched to avoid double-counting; logged lifts absorb WHOOP gym duration without duplicate rows
- **216+ tests** across backend workspaces (vitest)

## Repo layout

| Path | Purpose |
|------|---------|
| `backend/` | Express API, athlete snapshot, chat pipeline, wearables sync |
| `web/` | Vite + React browser app |
| `mobile/` | Expo React Native app (iOS-first, HealthKit stub) |
| `packages/shared/` | Shared TypeScript types and JSON schemas |
| `supabase/migrations/` | PostgreSQL schema |
| `docs/` | Architecture and product scope |

## Architecture (short)

Three layers. See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for the full picture.

```
DATA     →  WHOOP, Strava, ledger, deterministic math
CONTEXT  →  buildAthleteContext() + triage-selected slices
COACH    →  triage → stream / actions → memory → SSE
```

**Chat turn (streamed):** fast-model triage → shared `contextBlock` → coach stream (strong model) and/or action extract (fast model) → dual coach-model memory extract → client.

**Activity detail:** Training and Today activity rows expand to show all properties by source (logged session, Strava, WHOOP including per-zone HR when scored).

## Quick start (local PostgreSQL)

**Requirements:** Node.js 20+, PostgreSQL 17 (or any recent version). Docker is optional.

```powershell
npm install
copy backend\.env.example backend\.env
```

Set at minimum in `backend/.env`:

- `DATABASE_URL` — Postgres connection string
- `OPENAI_API_KEY` — enables coach, triage, parsers
- `OPENAI_MODEL`, `OPENAI_FAST_MODEL`, `OPENAI_COACH_MODEL` — see [Environment variables](#environment-variables)

```powershell
# One-time DB setup
$env:POSTGRES_ADMIN_PASSWORD = "YOUR_POSTGRES_PASSWORD"
.\scripts\setup-local-postgres.ps1

# API (3001) + web (5173)
npm run dev
```

Open **http://localhost:5173**. API health: **http://localhost:3001/api/health**.

Single-port production build:

```powershell
npm run build
npm run dev:api
# Web UI at http://localhost:3001
```

### Useful commands

```powershell
npm test              # all workspace tests
npm run db:migrate    # apply migrations
npm run db:seed       # seed data
```

## Environment variables

Templates: `backend/.env.example` (API) and `mobile/.env.example` (Expo). Do not commit `.env`.

### Required for coaching

| Variable | Typical value | Notes |
|----------|---------------|-------|
| `OPENAI_API_KEY` | `sk-…` | Without this, coach falls back to rule-based replies |
| `OPENAI_MODEL` | `gpt-4o-mini` | Parsers, food estimate, base tier |
| `OPENAI_FAST_MODEL` | `gpt-4o-mini` | Triage + diary action extraction |
| `OPENAI_COACH_MODEL` | `gpt-4o` | Coach stream + memory extraction |
| `OPENAI_BRIEF_MODEL` | *(optional)* | Today brief; defaults to coach model |

### Required for production (Railway)

| Variable | Notes |
|----------|-------|
| `DATABASE_URL` | Reference from Railway Postgres plugin |
| `NODE_ENV` | `production` |
| `APP_URL` | Public HTTPS origin, e.g. `https://your-app.up.railway.app` |
| `WHOOP_TOKEN_ENCRYPTION_KEY` | `openssl rand -hex 32`. Required in prod for WHOOP tokens |

Also set WHOOP/Strava OAuth credentials with **production** redirect URIs pointing at your API host (`…/api/wearables/whoop/callback`, etc.).

### Optional

| Variable | Purpose |
|----------|---------|
| `MEAL_VALIDATION_ENABLED` | Second LLM pass on food logs (default on when API key set) |
| `MEAL_VALIDATION_MODEL` | Override validation model |
| `WHOOP_WEBHOOK_URL` | Instant WHOOP updates instead of poll-only |
| `WHOOP_POLL_INTERVAL_MINUTES` | Background WHOOP sync (default 3) |
| `STRAVA_POLL_INTERVAL_MINUTES` | Background Strava sync (default 15) |
| `EXPO_PUBLIC_API_URL` | Mobile app API base (see `mobile/.env.example`) |

Full list and comments: **`backend/.env.example`**.

## Core principles

1. **Ledger is source of truth.** Meal macros come from the food DB and structured logs, not LLM guesses alone.
2. **Deterministic data layer.** Wearables sync, macro math, readiness signals (`push` / `cap` / `recover`).
3. **One athlete snapshot.** Chat, Today brief, and profile coach share the same context builders.
4. **Tiered models.** Fast LLM for routing and diary extraction; coach model for voice and memory.
5. **Indian home food.** Uncertainty ranges and parser clarification where portions are ambiguous.

Product definition: **[docs/PRODUCT_SCOPE.md](docs/PRODUCT_SCOPE.md)**.

## Chat API (for integrators)

| Method | Path | Notes |
|--------|------|-------|
| `POST` | `/api/chat/stream` | Main coach. SSE (`token`, `meta`, `done`) |
| `POST` | `/api/chat` | Non-streaming fallback |
| `GET` | `/api/chat/bootstrap` | History + greeting + suggestions |
| `POST` | `/api/profile/chat/stream` | Profile coach. SSE |
| `POST` | `/api/profile/chat` | Profile coach. JSON |
| `GET` | `/api/today` | Today dashboard payload |
| `GET` | `/api/training/day` | Training day with enriched activity detail |
| `GET` | `/api/running` | Running dashboard |

Send `X-User-Id` in production (see `NODE_ENV` in `.env.example`). Web uses Google OAuth or `POST /api/auth/session` for dev sessions.

## Version history

| Version | Highlights |
|---------|------------|
| **1.2** | Google login, weekly training UI (WHOOP + logged merge), coach logging improvements |
| **1.1** | Strava narratives, onboarding gate, coach eval framework |
| **1.0** | WHOOP/Strava sync, training dashboard, chat-first coach |
