# AI Fitness OS: Confirmed Product Scope

## Product Definition

**AI Fitness Operating System** is a chat-first, ledger-backed coaching app for body recomposition, training, nutrition, and recovery. The chat is the interface; structured memory and deterministic calculations are the product.

## Target User (Confirmed)

**Primary MVP user:**
- Adults 25–45 pursuing body recomposition
- Trains 3–5×/week (lifting + cardio/sports)
- Eats mixed Indian + global home-cooked food
- Has injury history (wrist, shoulder, Achilles, adductors)
- Wants daily operational guidance, not just tracking

**Secondary (v2+):** WHOOP/Apple Watch users; Indian diaspora frustrated with Western food DBs.

## Problem Statement (Confirmed)

1. Fragmented apps with no unified daily decision engine
2. Context-blind activity recommendations
3. Indian home food logging friction
4. AI trackers hallucinate macros
5. Injury constraints forgotten between sessions

## Differentiation (Confirmed)

| Incumbent | Gap we fill |
|-----------|-------------|
| MyFitnessPal | No coaching, weak Indian food, no injury/recovery context |
| Fitbod | No nutrition, no sport clearance |
| WHOOP | No food, limited injury constraints |
| Generic AI trackers | Hallucinated numbers, no structured ledger |

**Positioning:** *The app that remembers your injuries, understands your dal, and tells you whether today is a pickleball day, with numbers you can trust.*

## MVP v1 Scope (Confirmed, No Wearables)

**In:**
- Chat/voice food and workout logging
- Manual bodyweight, soreness, injury check-ins, body photos
- Daily calorie/protein targets (leg vs non-leg day)
- Structured Postgres ledger
- Deterministic calculations (macros, gaps, 7-day weight avg, volume trends)
- Rules engine v1 (injury blocks, DOMS, protein warnings)
- Recommendation engine v1
- GPT daily coach + weekly review
- Decision log

**Out:**
- Wearable sync, barcode, social, PT integrations, Android Health Connect

**Success criteria:**
- Indian lunch logged by voice in <60s
- "Can I play pickleball?" uses ledger + rules
- Macros never from GPT
- Weekly review uses pre-computed metrics only

## MVP v2 Scope (Confirmed, Apple HealthKit First)

**In:**
- HealthKit: sleep, HRV, resting HR, steps, workouts, active calories, body mass
- Nightly sync → `wearable_daily_metrics`
- Recovery rules v2 (HRV, sleep debt)
- Sync status UI

**Later:** WHOOP OAuth (v2.5), Garmin via HealthKit passthrough or enterprise API (v3)

## Architecture Principles (Confirmed)

1. Chat is interface; ledger is product
2. GPT = reasoning/coaching layer only
3. Objective calculations are deterministic
4. Safety rules are deterministic
5. GPT receives structured context packets
6. Indian food with ranges, not false precision
7. Injury-aware and recovery-aware
8. Long-term structured memory in DB

## Build Order

1. Schema + seed data
2. Deterministic core (calc, rules, recommendations)
3. Parsers (food, workout)
4. Mobile shell
5. Coach layer (context packet, prompts, validator)
6. Weekly review
7. HealthKit v2
