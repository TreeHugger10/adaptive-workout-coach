import { clamp, roundTo } from '@/lib/utils';
import {
  COVERAGE_LEVELS,
  MUSCLE_GROUPS,
  type CoverageLevel,
  type Exercise,
  type MuscleCoverageScore,
  type MuscleGroup,
} from '@/types/domain';

/**
 * Deterministic muscle-coverage scoring.
 *
 * This is the part of the product that makes workouts "adapt", and it is
 * deliberately *not* delegated to a language model: it must be stable,
 * explainable and testable. The AI consumes the output of this module as
 * context; it never computes it.
 *
 * See docs/workout-engine.md for the rationale behind each constant.
 */

/** Points credited to a muscle worked as a primary mover. */
export const PRIMARY_POINTS = 2;
/** Points credited to a muscle worked as a secondary/assisting mover. */
export const SECONDARY_POINTS = 1;

/**
 * Recency weights, as whole-day bands.
 *
 * The bands come straight from the product spec and are kept as a table rather
 * than a curve so that "why is this muscle marked low?" has a one-line answer.
 * Anything older than the last band has expired and contributes nothing, which
 * is what lets the UI say "not trained recently" with a straight face.
 */
export const RECENCY_BANDS: readonly { readonly maxDays: number; readonly weight: number }[] = [
  { maxDays: 3, weight: 1 },
  { maxDays: 7, weight: 0.7 },
  { maxDays: 14, weight: 0.4 },
];

/** Beyond this many days a contribution is dropped entirely. */
export const COVERAGE_WINDOW_DAYS = 14;

/**
 * Score at which a muscle group counts as fully covered for the window.
 *
 * Calibration: a muscle trained as a primary mover for three sets in two
 * sessions inside the last three days scores 2 x 2 = 4. Six points therefore
 * represents "comfortably covered" without a single session being able to
 * saturate a group on its own.
 */
export const SATURATION_SCORE = 6;

/** Normalised boundaries between the four reported levels. */
export const LEVEL_THRESHOLDS = { low: 0.34, moderate: 0.67 } as const;

/** One completed exercise, as the scorer sees it. */
export interface CoverageContribution {
  readonly exercise: Exercise;
  readonly sets: number;
  readonly performedAt: Date;
}

/** Recency weight for a contribution that happened `days` whole days ago. */
export function recencyWeight(days: number): number {
  if (days < 0) return 0;
  for (const band of RECENCY_BANDS) {
    if (days <= band.maxDays) return band.weight;
  }
  return 0;
}

/**
 * Volume weight from set count, centred on a three-set working prescription.
 *
 * Clamped so that a very high-set session cannot dominate the balance picture
 * and a single-set accessory still registers.
 */
export function volumeWeight(sets: number): number {
  if (!Number.isFinite(sets) || sets <= 0) return 0;
  return clamp(sets / 3, 0.5, 1.5);
}

export function levelForNormalized(normalized: number, score: number): CoverageLevel {
  if (score <= 0) return 'not_recent';
  if (normalized < LEVEL_THRESHOLDS.low) return 'low';
  if (normalized < LEVEL_THRESHOLDS.moderate) return 'moderate';
  return 'high';
}

/** Whole days between two instants, floored. Negative values clamp to 0. */
function wholeDaysBetween(earlier: Date, later: Date): number {
  const ms = later.getTime() - earlier.getTime();
  if (ms <= 0) return 0;
  return Math.floor(ms / 86_400_000);
}

export interface CoverageOptions {
  /** Overrides the saturation constant; used by tests and tuning scripts. */
  readonly saturationScore?: number;
}

/**
 * Scores every muscle group from a flat list of completed exercises.
 *
 * Always returns all 15 groups, so callers never have to handle a missing key
 * and the muscle-balance UI never has a hole in it.
 */
export function computeMuscleCoverage(
  contributions: readonly CoverageContribution[],
  now: Date,
  options: CoverageOptions = {},
): MuscleCoverageScore[] {
  const saturation = options.saturationScore ?? SATURATION_SCORE;

  const scores = new Map<MuscleGroup, number>();
  const lastTrained = new Map<MuscleGroup, number>();

  for (const contribution of contributions) {
    const days = wholeDaysBetween(contribution.performedAt, now);
    if (days > COVERAGE_WINDOW_DAYS) continue;

    const weight = recencyWeight(days) * volumeWeight(contribution.sets);
    if (weight <= 0) continue;

    const credit = (muscle: MuscleGroup, basePoints: number) => {
      scores.set(muscle, (scores.get(muscle) ?? 0) + basePoints * weight);
      const previous = lastTrained.get(muscle);
      if (previous === undefined || days < previous) lastTrained.set(muscle, days);
    };

    for (const muscle of contribution.exercise.primaryMuscles) credit(muscle, PRIMARY_POINTS);
    for (const muscle of contribution.exercise.secondaryMuscles) credit(muscle, SECONDARY_POINTS);
  }

  return MUSCLE_GROUPS.map((muscleGroup) => {
    const score = roundTo(scores.get(muscleGroup) ?? 0, 3);
    const normalized = roundTo(clamp(score / saturation, 0, 1), 3);
    return {
      muscleGroup,
      score,
      normalized,
      level: levelForNormalized(normalized, score),
      daysSinceLastTrained: lastTrained.get(muscleGroup) ?? null,
    };
  });
}

/** Keyed view of a coverage result, for lookups in the engine and the UI. */
export function toCoverageMap(
  scores: readonly MuscleCoverageScore[],
): Record<MuscleGroup, MuscleCoverageScore> {
  const fallback = (muscleGroup: MuscleGroup): MuscleCoverageScore => ({
    muscleGroup,
    score: 0,
    normalized: 0,
    level: 'not_recent',
    daysSinceLastTrained: null,
  });

  const map = Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, fallback(group)])) as Record<
    MuscleGroup,
    MuscleCoverageScore
  >;

  for (const score of scores) map[score.muscleGroup] = score;
  return map;
}

/** Groups ordered from least to most recently covered. Ties keep domain order. */
export function rankByNeed(scores: readonly MuscleCoverageScore[]): MuscleCoverageScore[] {
  const order = new Map(MUSCLE_GROUPS.map((group, index) => [group, index]));
  return [...scores].sort((a, b) => {
    if (a.normalized !== b.normalized) return a.normalized - b.normalized;
    return (order.get(a.muscleGroup) ?? 0) - (order.get(b.muscleGroup) ?? 0);
  });
}

/** Counts of each level, used for the dashboard snapshot. */
export function summariseLevels(
  scores: readonly MuscleCoverageScore[],
): Record<CoverageLevel, number> {
  const counts = Object.fromEntries(COVERAGE_LEVELS.map((level) => [level, 0])) as Record<
    CoverageLevel,
    number
  >;
  for (const score of scores) counts[score.level] += 1;
  return counts;
}
