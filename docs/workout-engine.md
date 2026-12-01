# The workout engine

Everything in `src/lib/workout-engine/` is a pure function of its inputs. No clock, no database,
no network — `now` is always a parameter. That is what makes the adaptive behaviour testable and
the AI layer optional.

## Pipeline

| Module         | Responsibility                                                     |
| -------------- | ------------------------------------------------------------------ |
| `equipment.ts` | Expand and filter the library to what the user can actually use    |
| `coverage.ts`  | Score muscle coverage from completed exercises, with recency decay |
| `cardio.ts`    | Damp lower-body volume after recent running                        |
| `bias.ts`      | Turn coverage + goals + cardio into per-muscle priorities          |
| `rotation.ts`  | Discourage repeats, and options the user keeps declining           |
| `sizing.ts`    | Map session length to pool size, sets and target completions       |
| `select.ts`    | Build the numbered pool in explicit, guaranteed passes             |
| `generate.ts`  | Assemble the workout, its title and its explanation                |
| `logging.ts`   | Translate completed numbers back into training data                |
| `analyze.ts`   | Deterministic post-session summary                                 |

## 1. Equipment filtering

Runs **before** anything else, and before any model sees a candidate. A prompt is not an
enforcement mechanism.

- `bodyweight` is always available.
- `full_commercial_gym` expands to dumbbells, barbell, bench, cable, machines, rack, kettlebells
  and the cardio machines. `adjustable_dumbbells` implies `dumbbells`.
- `home_gym` deliberately implies **nothing** — it means wildly different things to different
  people, so the specific items they also tick are what count.
- Exclusions apply _after_ expansion, so "full gym, but no machines" behaves as intended.
- An exercise is compatible only when **every** item it requires is available.

## 2. Muscle coverage

Per completed exercise, for each muscle it trains:

```
points = basePoints x recencyWeight(days) x volumeWeight(sets)

basePoints      primary mover 2, secondary mover 1
volumeWeight    clamp(sets / 3, 0.5, 1.5)
```

Recency is a band table, not a curve, so "why is this marked low?" has a one-line answer:

| Age       | Weight      |
| --------- | ----------- |
| 0–3 days  | 100%        |
| 4–7 days  | 70%         |
| 8–14 days | 40%         |
| 15+ days  | expired (0) |

Scores normalise against `SATURATION_SCORE = 6`. Calibration: a muscle trained as a primary mover
for three sets in two sessions inside three days scores 4, so six points is "comfortably covered"
and no single session can saturate a group on its own.

Levels: `not_recent` (score 0) · `low` (<0.34) · `moderate` (<0.67) · `high`.

All fifteen groups are always returned, so callers never handle a missing key.

## 3. Cardio influence

Only leg-dominant activities count — a swim leaves the lower body alone as far as this is
concerned.

```
contribution = intensityWeight x clamp(minutes / 45, 0.25, 2) x dayWeight
intensity     easy 1 · moderate 1.5 · hard 2.5 · race 3
dayWeight     today 1 · yesterday 0.7 · 2 days ago 0.4 · older 0
```

The result damps lower-body priority (`clamp(1 - score x 0.22, 0.4, 1)`), and past a threshold
shifts emphasis to upper body, core and hip stability and trims lower-body sets by one.

**It never removes lower-body work.** The floor is 0.4 on priority and two working sets. The
product rule is explicit: recent hard running reduces volume, it does not forbid training.

## 4. Bias

```
priority = (1 - normalizedCoverage)        inverse coverage
         + goalBonus                       additive, per goal
         x styleMultiplier                 per workout style
         x cardioAdjustment
```

Then `priority.core` is floored at `CORE_PRIORITY_FLOOR = 0.5`, applied **last**, so neither
cardio damping nor a style multiplier can push core training out of the programme.

Runner goals (`running_support`, `race_5k`, `race_10k`) add to calves, soleus, tibialis, glutes,
hip stability and core.

An exercise inherits `mean(primary priorities) + 0.12 x sum(secondary priorities)` — averaged, not
summed, so a compound lift cannot outrank a targeted exercise purely by touching more muscles.

## 5. Rotation

Two different things are discouraged:

| Signal                         | Penalty by sessions ago   |
| ------------------------------ | ------------------------- |
| You completed it               | 0.50 · 0.32 · 0.18 · 0.08 |
| You were offered it and passed | 0.18 · 0.12 · 0.08 · 0.04 |

60% of the completed penalty spills onto the rest of the movement **family**, so a sibling variant
is preferred over the identical lift but the pattern still gets trained.

The decline penalty is the quietly useful one: an option you keep skipping gradually stops being
offered, so the pool converges on what you will actually do.

Core functions rotate separately — categories absent from recent history come first, in canonical
order, so rotation is predictable rather than random.

## 6. Session sizing

| Session | Pool | Sets | Target | Core slots |
| ------- | ---- | ---- | ------ | ---------- |
| 15 min  | 6    | 2    | 4–5    | 2          |
| 20 min  | 8    | 2    | 4–5    | 2          |
| 30 min  | 10   | 2    | 5–7    | 2          |
| 45 min  | 10   | 3    | 5–7    | 3          |
| 60 min  | 11   | 3    | 7–9    | 3          |
| 75+ min | 12   | 3    | 7–9    | 3          |

`fitShapeToCandidates` shrinks these when the compatible pool is small — eight good options beat
ten padded with repeats.

## 7. Selection

Five explicit passes, so the product's promises are structural rather than emergent:

1. **Core slots** — rotated across the five core functions, distinct categories first.
2. **Runner slots** — `runnerSupport === 'key'` exercises, for runners.
3. **Pattern coverage** — a squat/lunge, a hinge, a push and a pull.
4. **Greedy fill** — highest remaining score, one per family, max two per category.
5. **Relaxed fill** — only if the caps left the pool short.

Ties break on a deterministic PRNG seeded from `userId:date`, so generation is reproducible (and
therefore testable) without a fixed bias toward whatever is first in the library.

### Ordering

The pool is round-robined across six movement buckets — lower compound, push, pull, core/carry,
calf/hip/balance, arm/shoulder isolation.

This matters because the user picks a subset: **any prefix of the list is still a balanced
session**. Doing only the first five is a real workout, not five squats.

## 8. Logging

`parseExerciseNumbers` accepts what people actually type (`1, 3, 4` / `1 3 4` / `2 and 5`).
`resolveCompletedNumbers` maps them onto pool items and **reports** out-of-range numbers rather
than silently dropping them.

Status is derived, not assumed:

- nothing completed → `SKIPPED`
- at or above the target minimum → `COMPLETED` (a flexible pool is _designed_ to be partly done)
- otherwise → `PARTIAL`

A user's stated "skipped" always wins; everything else defers to the ticked numbers.

## Tuning

The constants are exported and documented where they are defined. The honest places to tune:

- `SATURATION_SCORE` — how much training counts as "covered"
- `RECENCY_BANDS` — how long a session keeps counting
- `COMPLETED_PENALTY` / `DECLINED_PENALTY` — how aggressively exercises rotate
- `CORE_PRIORITY_FLOOR` — how insistent core programming is
- intensity and day weights in `cardio.ts`

Each has unit tests asserting the behaviour, not the number, so a deliberate change shows up as
one or two intentional test edits rather than a cascade.
