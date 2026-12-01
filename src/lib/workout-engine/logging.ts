import { unique } from '@/lib/utils';
import type { Exercise, MuscleGroup, WorkoutStatus } from '@/types/domain';

/**
 * Translating "I did 1, 3, 4, 5, 8, 10" into training data.
 *
 * This is the hinge of the whole product: the user logs numbers, and the app is
 * responsible for turning those numbers into exercises, muscle groups and
 * coverage. Keeping it pure means the translation is unit-tested rather than
 * hoped for.
 */

export interface PoolItem {
  readonly number: number;
  readonly exerciseId: string;
  readonly sets: number;
  readonly reps: string;
}

export interface ResolvedSelection {
  readonly completed: readonly PoolItem[];
  /** Numbers that were not in the pool. Reported back rather than ignored. */
  readonly unknownNumbers: readonly number[];
}

/**
 * Parses a free-text list of exercise numbers.
 *
 * Accepts the shapes people actually type: `1, 3, 4`, `1 3 4`, `1,3,4.`,
 * `1 and 3`. Out-of-range values are left to `resolveCompletedNumbers`.
 */
export function parseExerciseNumbers(input: string): number[] {
  const matches = input.match(/\d+/g);
  if (!matches) return [];
  return unique(matches.map(Number).filter((value) => Number.isInteger(value) && value > 0)).sort(
    (a, b) => a - b,
  );
}

/** Maps selected numbers onto pool items, reporting anything out of range. */
export function resolveCompletedNumbers(
  pool: readonly PoolItem[],
  numbers: readonly number[],
): ResolvedSelection {
  const byNumber = new Map(pool.map((item) => [item.number, item]));
  const completed: PoolItem[] = [];
  const unknownNumbers: number[] = [];

  for (const number of unique(numbers).sort((a, b) => a - b)) {
    const item = byNumber.get(number);
    if (item) completed.push(item);
    else unknownNumbers.push(number);
  }

  return { completed, unknownNumbers };
}

/**
 * Muscle groups trained by a set of completed exercises.
 *
 * Primary and secondary are kept apart because coverage scoring weights them
 * differently, while `all` is what the history page shows.
 */
export function musclesTrained(exercises: readonly Exercise[]): {
  primary: MuscleGroup[];
  secondary: MuscleGroup[];
  all: MuscleGroup[];
} {
  const primary = unique(exercises.flatMap((exercise) => exercise.primaryMuscles));
  const secondary = unique(exercises.flatMap((exercise) => exercise.secondaryMuscles)).filter(
    (muscle) => !primary.includes(muscle),
  );
  return { primary, secondary, all: [...primary, ...secondary] };
}

/**
 * Derives a status from how much of the pool was completed.
 *
 * A flexible pool is designed to be partially completed, so hitting the target
 * range counts as a completed workout rather than a partial one. Doing fewer is
 * `PARTIAL`, and doing none is `SKIPPED` — recorded plainly, without judgement.
 */
export function deriveStatus(
  poolSize: number,
  completedCount: number,
  targetMin: number,
): WorkoutStatus {
  if (completedCount <= 0) return 'SKIPPED';
  if (poolSize > 0 && completedCount >= poolSize) return 'COMPLETED';
  if (completedCount >= Math.max(1, targetMin)) return 'COMPLETED';
  return 'PARTIAL';
}

/** How the user described the session in the log or follow-up form. */
export const LOG_OUTCOMES = ['completed', 'partial', 'different', 'skipped'] as const;
export type LogOutcome = (typeof LOG_OUTCOMES)[number];

export const LOG_OUTCOME_LABELS: Record<LogOutcome, string> = {
  completed: 'I completed it',
  partial: 'I completed part of it',
  different: 'I did a different workout',
  skipped: 'I skipped it',
};

/**
 * Combines the user's stated outcome with what they actually ticked.
 *
 * The ticked numbers win where they disagree with "completed", because the
 * numbers are what drive coverage; stating "skipped" always wins, since the
 * user gets the final word on their own session.
 */
export function statusFromOutcome(
  outcome: LogOutcome,
  poolSize: number,
  completedCount: number,
  targetMin: number,
): WorkoutStatus {
  if (outcome === 'skipped') return 'SKIPPED';
  if (outcome === 'different') return completedCount > 0 ? 'PARTIAL' : 'SKIPPED';
  return deriveStatus(poolSize, completedCount, targetMin);
}
