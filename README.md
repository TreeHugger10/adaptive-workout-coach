# Adaptive Workout Coach

[![CI](https://github.com/TreeHugger10/adaptive-workout-coach/actions/workflows/ci.yml/badge.svg)](https://github.com/TreeHugger10/adaptive-workout-coach/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A full-stack strength-training coach built around a deterministic workout engine with an
optional, provider-agnostic AI layer on top.

The interesting part is not "an LLM writes gym workouts". It is the split: a tested, explainable
engine owns everything that has to be correct — equipment compatibility, muscle-coverage scoring,
rotation, session sizing, scheduling, the 24-hour follow-up — and a language model is given a
pre-filtered candidate list to select, order and explain. The app is fully functional with no API
key, no network and no database.

```
npm install && npm run dev
```

That is the whole setup. It boots on an in-memory driver seeded with three weeks of demo history
and a pending check-in. Postgres is a configuration change, not a prerequisite.

---

## The product concept

Most apps hand you a fixed routine you then fail to follow. This one hands you a **numbered pool**
of options — typically 10 for a 45-minute session — and expects you to do 5–7 of them.

```
1  Single-Leg Romanian Deadlift   3 x 6-10 per side   Hamstrings · Glutes      Dumbbells
2  Half-Kneeling Dumbbell Press   3 x 8-10 per side   Shoulders                Dumbbells
3  Renegade Row                   3 x 6-8 per side    Mid back · Core          Dumbbells
4  Plank                          2 x 30-60 sec       Core                     Bodyweight
5  Standing Calf Raise            3 x 15-20           Calves                   Bodyweight
...
```

You log `1, 3, 4, 5, 8, 10`. The app turns those numbers into exercises, muscle groups and
coverage, and the next session leans toward whatever you have been missing.

The pool is **interleaved across movement buckets**, so any prefix of the list is still a balanced
session. Doing only the first five is a real workout, not five squats.

## Features

- **Flexible exercise pools** sized from your session length (6–12 options, 2–3 working sets)
- **Number-based logging** — tick the ones you did, or answer the follow-up with a list
- **Muscle-balance tracking** over 15 groups, with recency decay and a plain-English explanation
- **Adaptive generation** biased toward neglected groups, away from what you just did
- **Exercise rotation** by family, including a penalty for options you keep declining
- **Core every session**, rotated across all five core functions
- **Runner support** — calf, soleus, tibialis, hip-stability and single-leg work for runners
- **Cardio awareness** — a hard run yesterday reduces lower-body volume rather than banning it
- **Recurring schedules** with timezone- and DST-correct resolution
- **24-hour follow-up** that is cancelled the moment you log the workout
- **In-app notifications**, with email/push/SMS behind one dispatcher interface
- **Provider-agnostic AI** (Claude, OpenAI) with a deterministic fallback that is always available
- **Two storage drivers** — Postgres via Prisma, or in-process for zero-setup demo and tests
- Light/dark/system themes, keyboard-operable throughout, built mobile-first

## Architecture

```
          Next.js App Router (RSC + Server Actions)
                          |
                 Application Services
       (onboarding · workouts · schedules · activity
        notifications · scheduler · dashboard)
                          |
        +-----------------+------------------+
        |                                    |
   Workout Engine                     Repository Port
   (pure functions)                          |
        |                          +---------+---------+
   Exercise Library           Prisma/Postgres    In-memory
        |
   AI Provider Interface
        |
   +----+-----+--------------+
   |          |              |
 Claude     OpenAI    Deterministic (always available)
```

```mermaid
flowchart TD
    U[User] --> UI[Next.js UI]
    UI --> SA[Server Actions]
    SA --> SVC[Application Services]

    SVC --> REPO[(Repository Port)]
    REPO --> PG[(PostgreSQL / Prisma)]
    REPO --> MEM[(In-memory driver)]

    SVC --> WE[Workout Engine]
    WE --> EQ[Equipment filter]
    WE --> MC[Muscle coverage + decay]
    WE --> ROT[Rotation + bias]
    WE --> SEL[Pool selection]

    SVC --> AIL[AI Provider Interface]
    AIL --> C[Claude]
    AIL --> O[OpenAI]
    AIL --> D[Deterministic fallback]
    AIL --> REC[Reconciliation gate]
    REC --> WE

    CRON[Cron / worker] --> TICK[Scheduler tick]
    TICK --> SVC
    TICK --> N[Notifications]
```

### Developer documentation

| Document                                         | Covers                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------ |
| [docs/architecture.md](docs/architecture.md)     | Layers, dependency rules, request flows, auth, error handling                        |
| [docs/workout-engine.md](docs/workout-engine.md) | Every stage of the pipeline, with the constants and why they are what they are       |
| [docs/ai-providers.md](docs/ai-providers.md)     | The provider contract, structured output, the reconciliation gate, adding a provider |
| [docs/scheduling.md](docs/scheduling.md)         | Timezone/DST resolution, the idempotent tick, the 24-hour follow-up lifecycle        |
| [docs/database.md](docs/database.md)             | Schema, the two drivers, constraints that carry meaning, migrations                  |

**The load-bearing idea:** the AI never owns state and never decides what is safe or available.
It receives a candidate list that has already been filtered to the user's equipment and
restrictions, and its response passes through a reconciliation gate that drops hallucinated
exercises, de-duplicates movement families, enforces the core quota and rehydrates every display
field from the library. A response that cannot be repaired is discarded in favour of the engine.

### Directory structure

```
src/
  app/                    routes: /, /login, /onboarding, /dashboard, /workout/[id],
                          /history, /muscle-balance, /schedule, /activity, /settings,
                          /notifications, /api/cron/tick, /api/health
  components/             ui primitives (button, card, form, feedback) + layout shell
  features/               onboarding · workouts · muscle-balance · schedule · activity
                          notifications · auth
  data/exercises/         the exercise library (104 exercises)
  lib/
    workout-engine/       equipment · coverage · cardio · bias · rotation · sizing
                          select · generate · logging · analyze   (all pure)
    ai/                   provider interface, prompts, schemas, reconcile, providers/
    scheduling/           follow-up rules, slot resolution
    notifications/        channel dispatchers
    time/                 timezone-aware date maths
    validation/           Zod schemas for domain + forms
    auth/                 scrypt passwords, JWT session tokens
  server/
    ports/                storage interface + domain records
    repositories/         prisma.ts · memory.ts
    services/             application layer
    actions/              Server Actions
    seed/                 demo data
prisma/                   schema.prisma · seed.ts
tests/                    unit/ · integration/
```

## Local installation

```bash
git clone <repository-url>
cd adaptive-workout-coach
npm install
npm run dev
```

Open <http://localhost:3000> and click **Explore the demo account**.

### Running against PostgreSQL

```bash
cp .env.example .env
# set DATA_DRIVER=postgres and DATABASE_URL
npm run db:migrate      # create the schema
npm run db:seed         # exercise library + demo user
npm run dev
```

### Environment variables

See [`.env.example`](.env.example). Nothing is required for local development.

| Variable                                | Purpose                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------- |
| `DATA_DRIVER`                           | `memory` (default) or `postgres`                                           |
| `DATABASE_URL`                          | Required when `DATA_DRIVER=postgres`                                       |
| `AUTH_SECRET`                           | Session cookie signing key; required in production (32+ chars)             |
| `ENABLE_DEMO_LOGIN`                     | Demo sign-in button; defaults on outside production with the memory driver |
| `AI_PROVIDER`                           | `deterministic` (default), `anthropic`, or `openai`                        |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | Claude access                                                              |
| `OPENAI_API_KEY` / `OPENAI_MODEL`       | OpenAI access                                                              |
| `CRON_SECRET`                           | Bearer token for `/api/cron/tick`; required outside development            |
| `EMAIL_TRANSPORT` / `EMAIL_FROM`        | `console` writes to the server log — no paid service needed                |

Secrets are read through one validated module (`src/lib/env.ts`); nothing reads `process.env`
directly, and no secret is ever returned to the client.

## Development

```bash
npm run dev          # dev server
npm run worker       # scheduler worker (generates workouts, delivers notifications)
npm run typecheck
npm run lint
npm run test
npm run verify       # typecheck + lint + test
npm run build
```

## How scheduling works

Time-based behaviour is deterministic application code, never a model remembering to wake up.

1. A schedule row says _Monday 16:30_. `src/lib/scheduling/slots.ts` resolves that to a UTC
   instant in the user's timezone, correctly across DST.
2. `runSchedulerTick` generates a workout for every slot in a window (36 hours ahead, 12 hours
   of catch-up) and queues two notifications: a reminder at the slot time, and a check-in
   24 hours later.
3. Logging the workout cancels the check-in. The scheduler also re-checks at send time, so a
   race between the tick and the user logging cannot produce a check-in for a recorded session.
4. The tick is **idempotent** — run it every minute, re-run it after a failure, run the worker
   and a cron at once; duplicates are impossible.

Drive it however suits the deployment:

- **Local / self-hosted:** `npm run worker`
- **Serverless:** point any cron at `POST /api/cron/tick` with `Authorization: Bearer $CRON_SECRET`

## How the AI integration works

One interface:

```ts
interface WorkoutAIProvider {
  generateWorkout(input: WorkoutGenerationInput): Promise<GeneratedWorkout>;
  analyzeWorkoutLog(input: WorkoutLogInput): Promise<WorkoutAnalysis>;
}
```

**Claude** uses a single forced tool call — the tool's `input_schema` _is_ the response contract,
so there is no prose to parse. **OpenAI** uses `response_format: json_schema` with `strict: true`,
the equivalent guarantee. Both responses are parsed with Zod and then reconciled against the
engine. Adding a provider means implementing the interface and registering it in
`src/lib/ai/index.ts`.

Prompts are versioned constants in `src/lib/ai/prompts/`, not strings built inside route handlers.

### What works with no API key

Everything. `AI_PROVIDER=deterministic` is the default and the deterministic engine produces the
complete workout: equipment-correct, coverage-aware, core quota met, runner work included, with a
written explanation. When a configured provider fails, times out or returns something unusable,
the same engine takes over and the reason is surfaced as a user-facing warning rather than an
error.

## Muscle coverage algorithm

Per completed exercise: **+2** per primary mover, **+1** per secondary, scaled by set count
(clamped to 0.5–1.5× around a three-set prescription). Then recency decay:

| Age       | Weight  |
| --------- | ------- |
| 0–3 days  | 100%    |
| 4–7 days  | 70%     |
| 8–14 days | 40%     |
| 15+ days  | expired |

Scores normalise against a saturation constant of 6 points and map onto _not trained recently /
recently low / moderate / high_. Deliberately a lookup table rather than a curve, so "why is this
marked low?" has a one-line answer. The UI uses a single-hue sequential ramp — coverage is an
ordered magnitude, not a good/bad score, and the product does not present clinical judgements.

## Testing

```bash
npm run test
```

217 tests across 14 files:

- **Unit** — equipment expansion and filtering, coverage scoring and decay, cardio damping, bias
  and goal weighting, rotation and core-function rotation, session sizing, number-based logging,
  timezone/DST maths, AI output schemas and the reconciliation gate (including hallucinated
  exercise ids, duplicate families, missing core work and unavailable equipment)
- **Integration** — onboarding writes profile/equipment/restrictions/schedule; generation stores a
  session; ticking updates the workout; logging computes coverage and suppresses the follow-up;
  skipped workouts record cleanly; the scheduler is idempotent; the 24-hour follow-up sends,
  cancels and survives races; AI failure falls back without leaking internals; the demo seed
  produces the documented scenario

Integration tests run against the in-memory driver and the real services, engine and scheduler —
no database, and no mocking of business logic.

## Demo data

`seedDemoData` builds the demo by **driving the real services**, not by inserting fixture rows:
every historical workout comes from the actual engine, generated "as of" its own date so each one
only knows about the sessions before it, and the upcoming session and notifications come from a
real scheduler tick.

The scenario: a recreational runner training for a 10K, dumbbells and bodyweight only, three
sessions a week, flexible full-body pools, usually completing 5–7 of 10, core every session —
plus one partial, one skipped, one "did something else", three weeks of cardio, an upcoming
workout and a pending 24-hour check-in.

## Screenshots

_Placeholders — capture from the running demo._

| Dashboard                        | Muscle balance                        | Workout logging                |
| -------------------------------- | ------------------------------------- | ------------------------------ |
| `docs/screenshots/dashboard.png` | `docs/screenshots/muscle-balance.png` | `docs/screenshots/workout.png` |

## Publishing to GitHub

```bash
git remote add origin <REPOSITORY_URL>
git push -u origin main
```

Or with the GitHub CLI:

```bash
gh repo create adaptive-workout-coach --public --source=. --remote=origin --push
```

## Future improvements

- Apple Health, Fitbit and Garmin import (the activity record is already the only integration point)
- Web push and real email delivery (the dispatcher interface exists)
- OAuth sign-in with GitHub/Google, and a revocable session table
- Per-exercise load tracking and progression
- Advanced analytics: volume trends, movement-pattern balance over time
- A native mobile client against the same services

## License

MIT — see [LICENSE](LICENSE).

---

This is a portfolio project. It is not medical advice, it does not diagnose injuries, and it
deliberately avoids claiming that weakness in one muscle caused any symptom.
