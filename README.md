# Apex

**Train · Fuel · Recover** — AI coaching, nutrition, and wearable-aware training.

A chat-first fitness OS with a structured ledger and deterministic data layer. WHOOP, Strava, meals, lifts, and injuries feed one athlete snapshot; the LLM coaches on top of real numbers — not hallucinated macros.

## What you get

- **Unified coach chat** — log food and workouts, ask training questions, get weekly reviews; streaming replies on web and mobile
- **Today dashboard** — recovery-aware brief, energy balance, training card (coach model by default)
- **Running & training** — Strava history, volume, PRs; lift progression
- **Profile coach** — goals, targets, schedule; durable memory across sessions
- **Wearables** — WHOOP + Strava OAuth sync into the same snapshot chat uses

Postgres is the source of truth. The LLM routes, reasons, and writes diary actions — it does not own your macro math.

## Repo layout

| Path | Purpose |
|------|---------|
| `backend/` | Express API, athlete snapshot, chat pipeline, wearables sync |
| `web/` | Vite + React browser app |
| `mobile/` | Expo React Native app (iOS-first, HealthKit) |
| `packages/shared/` | Shared TypeScript types and JSON schemas |
| `supabase/migrations/` | PostgreSQL schema |
| `docs/` | Architecture and product scope |

## Architecture (short)

Three layers — see **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for the full picture.

```
DATA     →  WHOOP, Strava, ledger, deterministic math
CONTEXT  →  buildAthleteContext() + triage-selected slices
COACH    →  triage → stream / actions → memory → SSE
```

**Chat turn (streamed):** fast-model triage → shared `contextBlock` → coach stream (strong model) and/or action extract (fast model) → dual coach-model memory extract → client.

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

Templates: `backend/.env.example` (API) and `mobile/.env.example` (Expo).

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
| `WHOOP_TOKEN_ENCRYPTION_KEY` | `openssl rand -hex 32` — required in prod for WHOOP tokens |

Also set WHOOP/Strava OAuth credentials with **production** redirect URIs pointing at your API host (`…/api/wearables/whoop/callback`, etc.).

### Optional

| Variable | Purpose |
|----------|---------|
| `MEAL_VALIDATION_ENABLED` | Second LLM pass on food logs (default on when API key set) |
| `MEAL_VALIDATION_MODEL` | Override validation model |
| `WHOOP_WEBHOOK_URL` | Instant WHOOP updates instead of poll-only |
| `EXPO_PUBLIC_API_URL` | Mobile app API base (see `mobile/.env.example`) |

Full list and comments: **`backend/.env.example`**.

## Core principles

1. **Ledger is source of truth** — meal macros come from the food DB and structured logs, not LLM guesses alone.
2. **Deterministic data layer** — wearables sync, macro math, readiness signals (`push` / `cap` / `recover`).
3. **One athlete snapshot** — chat, Today brief, and profile coach share the same context builders.
4. **Tiered models** — fast LLM for routing and diary extraction; coach model for voice and memory.
5. **Indian home food** — uncertainty ranges and parser clarification where portions are ambiguous.

Product definition: **[docs/PRODUCT_SCOPE.md](docs/PRODUCT_SCOPE.md)**.

## Chat API (for integrators)

| Method | Path | Notes |
|--------|------|-------|
| `POST` | `/api/chat/stream` | Main coach — SSE (`token`, `meta`, `done`) |
| `POST` | `/api/chat` | Non-streaming fallback |
| `GET` | `/api/chat/bootstrap` | History + greeting + suggestions |
| `POST` | `/api/profile/chat/stream` | Profile coach — SSE |
| `POST` | `/api/profile/chat` | Profile coach — JSON |

Send `X-User-Id` in production (see `NODE_ENV` in `.env.example`).
