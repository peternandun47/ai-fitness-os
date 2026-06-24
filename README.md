# Apex

Train · Fuel · Recover — AI coaching, nutrition, and wearable-aware training.

Chat-first fitness, nutrition, recovery, and body recomposition coach with a structured ledger and deterministic data layer (macros, wearables, signals).

## Architecture

- **backend/**: Node.js/Express API, athlete snapshot, GPT coach
- **web/**: Browser UI (Vite + React)
- **mobile/**: Expo React Native app (iOS-first, HealthKit v2)
- **packages/shared/**: Shared TypeScript types and schemas
- **supabase/migrations/**: PostgreSQL schema with RLS

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the Data → Context → Coach model.

## Quick Start (local PostgreSQL)

**Requirements:** Node.js 20+, PostgreSQL 17 (or any recent version). Docker is optional.

```powershell
npm install
copy backend\.env.example backend\.env

# One-time DB setup
$env:POSTGRES_ADMIN_PASSWORD = "YOUR_POSTGRES_PASSWORD"
.\scripts\setup-local-postgres.ps1

# Start API + browser UI
npm run dev
```

Open **http://localhost:5173** for the web app (API runs on port 3001).

For a single-port production build:

```powershell
npm run build
npm run dev:api
# Web UI at http://localhost:3001
```

## Core Principles

1. **Ledger is source of truth** — meal macros come from the food DB, not LLM estimates.
2. **Deterministic data layer** — wearables sync, macro math, signals (`push` / `cap` / `recover`).
3. **One athlete snapshot → LLM coaches** — chat, Today brief, profile chat share the same context.
4. **Indian home food** with uncertainty ranges and parser clarification.

See [docs/PRODUCT_SCOPE.md](docs/PRODUCT_SCOPE.md) for full product definition.
