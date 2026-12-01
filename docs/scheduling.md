# Scheduling and the 24-hour follow-up

## The rule

**Time-based behaviour is deterministic application code.** Nothing relies on a language model
remembering to come back in 24 hours. The queue lives in the database; the tick is ordinary code.

## From a schedule row to an instant

A `WorkoutSchedule` row is `{ weekday: 1, localTime: "16:30", enabled: true }`. Turning that into
`2026-03-16T20:30:00Z` is timezone- and DST-sensitive, so it lives in `src/lib/time/zoned.ts` as
pure functions over `Intl.DateTimeFormat` — no date library.

The subtle parts, all unit-tested:

- `zonedTimeToUtc` runs two passes, because the offset depends on the instant you are solving
  for. Around a DST transition a wall clock can be ambiguous or non-existent; it resolves to the
  first instant that actually exists, which is what a user expects from a recurring reminder.
- `addZonedDays` shifts wall-clock days, so "a week later at 16:30" is still 16:30 local even
  across a transition — a naive `+7 x 86400000` lands at 15:30.
- `zonedDayDifference` counts whole _local_ days, so a 23:30 session is "today" and not
  "yesterday" because of a UTC rollover.

## The tick

`runSchedulerTick(repositories, now)` in `src/server/services/scheduler.ts` does exactly two
things, in order:

1. **Generate.** For every enabled schedule slot in the window, create a workout if one does not
   exist. The window is 36 hours ahead (so today's session is waiting when you open the app) and
   12 hours of catch-up (so a worker that was down for a morning recovers, without resurrecting
   last week).
2. **Deliver.** Send every notification that is due, re-checking follow-ups first.

### Idempotence

Running it twice produces nothing new. Three layers guarantee it:

- `findByScheduleSlot` checks before generating.
- A unique constraint on `(userId, scheduleId, scheduledFor)` backs that up at the database level.
  Postgres treats `NULL scheduleId` as distinct, so ad-hoc workouts are unconstrained.
- A `CONFLICT` from a concurrent tick is counted as a skip, not an error.

So you can run it every minute, retry after a failure, and run the worker and a cron
simultaneously.

## The follow-up lifecycle

```
workout created   -> reminder queued at scheduledFor
                  -> check-in queued at scheduledFor + 24h

workout logged    -> check-in cancelled (cancelledAt set, never sent)

24h, still unlogged -> check-in delivered:
                       "How did your workout go?"
                       I completed it / part of it / something else / I skipped it
```

The check-in links straight to the workout page, where the same logger records the exercise
numbers — one write path, so answering a follow-up and logging normally produce identical state.

### Why it is cancelled twice

Logging cancels the pending check-in immediately (`cancelFollowUp`). `deliverDueNotifications`
_also_ re-checks each follow-up against the workout's current state right before sending.

That closes the race where a tick picks up a due check-in at the same moment the user is logging.
Without the second check, someone could log a workout and still be asked about it seconds later.
`tests/integration/scheduler.test.ts` covers this case explicitly.

Reminders get the same treatment: there is no point reminding someone about a session they have
already recorded.

## Running the scheduler

**Local / self-hosted**

```bash
npm run worker        # default 60s, set WORKER_INTERVAL_MS to change
```

The worker guards against overlap (a slow tick is never followed by a second one) and drains the
current tick on SIGINT/SIGTERM rather than being killed mid-write.

**Serverless**

```bash
curl -X POST https://your-app/api/cron/tick \
  -H "Authorization: Bearer $CRON_SECRET"
```

`GET` is accepted too, because several cron providers only issue GETs.

For Vercel Cron, add to `vercel.json`:

```json
{ "crons": [{ "path": "/api/cron/tick", "schedule": "*/5 * * * *" }] }
```

### Endpoint security

`CRON_SECRET` is a bearer token compared without early exit. Without one configured the route
refuses outside development, so deploying and forgetting to set the secret cannot leave an open
endpoint.

## Notifications

A notification is a **row** created when the workout is created and delivered later. Delivery
goes through `NotificationDispatcher` in `src/lib/notifications/channels.ts`:

| Channel        | Status                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------- |
| `IN_APP`       | Shipped. The row _is_ the delivery; marking it sent makes it visible.                     |
| `EMAIL`        | Console transport — writes to the server log, so local development needs no paid service. |
| `PUSH` / `SMS` | Interface present, not configured.                                                        |

`deliver()` never throws. A failed reminder must not fail the tick or roll back a workout that
was generated successfully.

A unique constraint on `(workoutSessionId, type)` means at most one reminder and one check-in per
workout, which is what makes queueing idempotent.

## Testing time-based behaviour

Every function takes `now` as a parameter, so the whole lifecycle is tested without waiting a day
or mocking the clock:

```ts
await deliverDueNotifications(repos, new Date(BASE_NOW.getTime() + 25 * HOUR));
```

Covered: not sent at 23 hours, sent at 25, cancelled when logged first, cancelled when logged
after the due time but before the tick, reminders cancelled for resolved workouts, and the
dashboard surfacing a pending check-in that disappears once answered.

## Extending

The tick is one function over the repository port, so moving to a queue means calling it from a
consumer instead of a timer. For many users, shard by user id or process slots in batches — the
generation loop is already per-slot and failure-isolated.
