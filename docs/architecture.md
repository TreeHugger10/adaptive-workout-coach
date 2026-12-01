# Architecture

## The one decision everything else follows from

**Deterministic code owns correctness; the language model owns language.**

Anything that has to be right — what equipment you own, which muscles a session covers, when a
reminder fires, whether a workout has been logged — is plain, tested TypeScript. The AI is handed
a pre-filtered candidate list and asked to select, order and explain. Its answer then passes
through a gate that can reject or repair it.

This is what makes the app usable with no API key, testable without mocking an LLM, and safe when
a provider returns something strange.

## Layers

```
Next.js App Router
  app/           routes, server components, Server Actions entry points
  components/    presentational primitives, no business logic
  features/      feature-scoped components and view models
        |
Application services          src/server/services
  orchestrate: load context -> call engine/AI -> persist -> queue notifications
        |
  +-----+--------------------------+
  |                                |
Workout engine              Repository port       src/server/ports
src/lib/workout-engine        |
pure functions          +-----+------+
                        |            |
                   Prisma driver  Memory driver
```

### Dependency rules

- `lib/workout-engine/**` imports nothing from `server/**`. It is pure: no clock, no database,
  no network. `now` is always a parameter.
- `server/services/**` depends on the **port** (`server/ports/repository.ts`), never on Prisma.
- `server/repositories/prisma.ts` is the only module in the codebase that imports `@prisma/client`.
- `components/ui/**` knows nothing about workouts.
- Only `lib/env.ts` reads `process.env`.

Each of these is a line you can grep for, which is the point — they are checkable, not aspirational.

## Request flow: generating a workout

1. `generateWorkoutAction` (Server Action) validates input with Zod.
2. `buildGenerationInput` loads the user, profile, equipment, restrictions, recent sessions and
   recent cardio, then **filters the exercise library** to compatible candidates.
3. `generateWorkout` (the coach) picks a provider. With none configured it calls the engine
   directly.
4. A provider receives the candidate list, returns a proposal, and `reconcileAiWorkout` validates
   and repairs it against engine invariants.
5. The service persists the session and its numbered exercises, then queues a reminder and a
   24-hour check-in.

At no point can a workout contain an exercise the user cannot perform: step 2 removed it before
any model saw it, and step 4 would drop it even if one were hallucinated.

## Request flow: logging a workout

1. Ticking a box calls `toggleExerciseAction` — optimistic in the UI, persisted behind it, so
   progress survives a locked phone mid-session.
2. Choosing an outcome calls `logWorkoutAction`, which:
   - resolves the ticked numbers to pool items, reporting any that are out of range
   - derives a status (`statusFromOutcome`)
   - writes completion flags, per-session muscle coverage and the log row
   - asks the coach for a short summary (falling back to the built-in one)
   - **cancels the pending 24-hour check-in**

## Storage drivers

`DATA_DRIVER` selects between Prisma/Postgres and an in-process store. The memory driver is not a
stub: it enforces the same uniqueness constraints as the schema, so a test that passes against it
will pass against Postgres.

It exists for two reasons: `npm install && npm run dev` is a working app with no database, and the
integration tests exercise the real services, engine and scheduler without one.

Both the memory store and the Prisma client are cached on `globalThis`, because Next.js
re-evaluates modules on Fast Refresh and a fresh store mid-session would silently invalidate
everyone's session cookie.

## Authentication

Credentials with scrypt (Node standard library — no native build step), and a signed JWT in an
HttpOnly, SameSite=Lax cookie. Sessions are stateless so auth behaves identically under both
storage drivers.

The trade-off is that a token cannot be revoked before it expires. Mitigations in place: a
14-day lifetime with sliding renewal, and the user record is re-read on every request so a deleted
user cannot keep browsing. If revocation becomes a requirement, add a sessions table or move to
Auth.js — `server/auth/session.ts` is the only module that would change.

## Error handling

`AppError` carries a stable code and a `userMessage` that is safe to render. Internal detail
stays in `cause` and is logged server-side only. Every Server Action returns the same
`ActionResult` shape, so the UI has exactly one thing to handle and no internal error text can
reach the browser.

## Why not a component library

The UI primitives are hand-written in the shadcn/ui style (`cva` for variants, `cn` for merging)
on native elements. Every control is a real `<button>`, `<input>`, `<fieldset>` or `<details>`,
which means keyboard support and screen-reader semantics come for free rather than being
reconstructed with ARIA. It also keeps the dependency surface small.
