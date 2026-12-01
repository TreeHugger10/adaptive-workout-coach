# Database

## Two drivers, one port

Application services depend on `src/server/ports/repository.ts` and nothing else. Two drivers
implement it:

| Driver              | `DATA_DRIVER`      | Used for                                        |
| ------------------- | ------------------ | ----------------------------------------------- |
| Prisma / PostgreSQL | `postgres`         | Real deployments                                |
| In-process          | `memory` (default) | Zero-setup demo, development, integration tests |

The memory driver is not a stub. It enforces the same uniqueness constraints as the schema —
duplicate schedule slots, duplicate workouts for a slot, one notification per `(session, type)` —
so a test that passes against it passes against Postgres.

It exists so that `npm install && npm run dev` is a working application, and so the integration
tests exercise the real services, engine and scheduler without a database. Each server process
holds its own copy, which is why it is documented as a demo driver rather than a deployment
target.

Both it and the Prisma client are cached on `globalThis`: Next.js re-evaluates modules on Fast
Refresh, and a fresh store mid-session would silently invalidate every session cookie.

## Why domain vocabularies are strings

Structural enums — `WorkoutStatus`, `NotificationType`, `NotificationChannel` — are real Postgres
enums.

The large vocabularies (muscle groups, equipment, goals, exercise categories, core categories,
difficulties) are stored as validated strings. The single source of truth for those is
`src/types/domain.ts`, and keeping a Prisma enum in lockstep with a TypeScript union through
every migration is a standing source of drift for no integrity gain that the write path does not
already provide.

Instead, both boundaries are guarded:

- **Writes** go through strict Zod schemas (`src/lib/validation/domain.ts`).
- **Reads** go through lenient coercion (`coerceEnum`, `coerceEnumArray`). If the exercise library
  drops a muscle group, an old row loses that value rather than crashing the history page.

`src/server/repositories/prisma.ts` is the only module that imports `@prisma/client`, and every
row is mapped onto a plain domain record on the way out.

## Models

| Model                 | Notes                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `User`                | Email, scrypt hash (null for the demo account), IANA timezone, theme, AI provider, `onboardedAt` |
| `UserProfile`         | Session length, style, goals, weekly frequency, `runs`, `cardioPattern` (validated JSON)         |
| `UserEquipment`       | One row per item, unique per user                                                                |
| `ExerciseRestriction` | `kind`: dislike · cannot_do · substitute · limitation · avoid_equipment                          |
| `WorkoutSchedule`     | Weekday + `"HH:MM"` local time + enabled; unique per `(user, weekday, time)`                     |
| `Exercise`            | The library. `id` **is** the slug, so workouts reference a readable, stable key                  |
| `WorkoutSession`      | Title, reasoning, focus groups, target range, `source`, optional `scheduleId`                    |
| `WorkoutExercise`     | `orderNumber` is the number the user logs against; unique per session                            |
| `WorkoutLog`          | Outcome, notes, perceived difficulty, duration, coach summary and its source                     |
| `MuscleCoverage`      | Points this session contributed, **before** recency decay                                        |
| `ActivityLog`         | Manual cardio; feeds the engine's lower-body damping                                             |
| `Notification`        | Type, channel, `scheduledFor`, `sentAt`, `readAt`, `cancelledAt`                                 |

### Constraints that carry meaning

```prisma
@@unique([userId, scheduleId, scheduledFor])   // WorkoutSession
```

The duplicate-generation guard. `NULL scheduleId` is distinct in Postgres, so scheduled sessions
cannot be duplicated while ad-hoc ones stay unconstrained.

```prisma
@@unique([workoutSessionId, type])             // Notification
```

At most one reminder and one check-in per workout. This is what makes queueing idempotent — a
second attempt is a no-op rather than a duplicate.

```prisma
@@unique([workoutSessionId, orderNumber])      // WorkoutExercise
```

Exercise numbers are the user-facing identity of a pool item, so they must be unique within it.

### Why coverage is stored per session

`MuscleCoverage` holds the points a session contributed _before_ decay. Current coverage is
always recomputed from completed exercises (`loadMuscleCoverage`), so changing the decay bands
re-scores history correctly instead of leaving stale aggregates.

The stored rows let the history page say what a given workout covered, independently of how long
ago it was.

## Setup

```bash
cp .env.example .env
# DATA_DRIVER=postgres
# DATABASE_URL=postgresql://postgres:postgres@localhost:5432/adaptive_workout_coach

npm run db:migrate    # create and apply a migration (development)
npm run db:seed       # exercise library + demo user
npm run db:studio     # browse
```

Production uses `npm run db:deploy` (`prisma migrate deploy`), which applies committed migrations
without generating new ones.

`prisma generate` runs automatically on `postinstall`.

### prisma.config.ts

Configuration lives here rather than in `package.json#prisma`, which Prisma 7 removes. One
gotcha it handles: once a config file exists, the CLI **stops auto-loading `.env`**, so the file
loads `.env` and `.env.local` explicitly — otherwise `prisma migrate dev` would not see
`DATABASE_URL`.

## Seeding

`seedDemoData` drives the real application services rather than inserting fixture rows. Each
historical workout is generated "as of" its own date, so it only knows about the sessions before
it, and the upcoming session and notifications come from a real scheduler tick.

The demo therefore shows genuine adaptive behaviour, and the seed doubles as an end-to-end
exercise of the whole stack. It is idempotent: the library is upserted and an existing demo
user's history is left alone.

## Adding a field

1. Add it to the domain tuple or interface in `src/types/domain.ts`.
2. Add it to the Prisma schema; run `npm run db:migrate`.
3. Add it to the record in `src/server/ports/models.ts`.
4. Map it in `src/server/repositories/prisma.ts` and store it in `memory.ts`.
5. If it is user-supplied, add a Zod schema in `src/lib/validation/`.

The compiler enforces steps 3–4: both drivers implement the same interface, so missing one is a
type error rather than a runtime surprise.
