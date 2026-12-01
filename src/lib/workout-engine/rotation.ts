import { roundTo } from '@/lib/utils';
import { CORE_CATEGORIES, type CoreCategory, type Exercise } from '@/types/domain';
import type { RecentWorkout } from './types';

/**
 * Exercise rotation.
 *
 * Two things are discouraged, for different reasons:
 *
 * 1. Repeating the exact same movement session after session — handled by a
 *    per-slug penalty, with a smaller knock-on penalty for the whole family so
 *    a sibling variant is preferred over the identical lift.
 * 2. Keeping an option the user clearly does not want — if an exercise has been
 *    offered repeatedly and never ticked off, it loses ground. That makes the
 *    pool quietly converge on what the user will actually do.
 */

/** Penalty for having *completed* the exercise, indexed by sessions ago. */
const COMPLETED_PENALTY: readonly number[] = [0.5, 0.32, 0.18, 0.08];

/** Penalty for having been offered it and passed, indexed by sessions ago. */
const DECLINED_PENALTY: readonly number[] = [0.18, 0.12, 0.08, 0.04];

/** Share of the slug penalty that spills onto the rest of the family. */
const FAMILY_SPILL = 0.6;

export interface RotationState {
  readonly slugPenalty: ReadonlyMap<string, number>;
  readonly familyPenalty: ReadonlyMap<string, number>;
  /**
   * Core categories trained recently, most recent first. Drives core rotation
   * through anti-extension, anti-rotation, lateral stability, flexion and carries.
   */
  readonly recentCoreCategories: readonly CoreCategory[];
}

export const EMPTY_ROTATION_STATE: RotationState = {
  slugPenalty: new Map(),
  familyPenalty: new Map(),
  recentCoreCategories: [],
};

/**
 * Builds rotation penalties from recent sessions.
 *
 * `recentWorkouts` is expected newest-first; the caller owns the ordering so
 * that this stays a pure function of its inputs.
 */
export function computeRotationState(
  recentWorkouts: readonly RecentWorkout[],
  library: ReadonlyMap<string, Exercise>,
): RotationState {
  const slugPenalty = new Map<string, number>();
  const familyPenalty = new Map<string, number>();
  const recentCoreCategories: CoreCategory[] = [];

  recentWorkouts.forEach((workout, index) => {
    const completedWeight = COMPLETED_PENALTY[index] ?? 0;
    const declinedWeight = DECLINED_PENALTY[index] ?? 0;
    if (completedWeight === 0 && declinedWeight === 0) return;

    const completed = new Set(workout.completedSlugs);

    for (const slug of workout.poolSlugs) {
      const exercise = library.get(slug);
      const wasCompleted = completed.has(slug);
      const weight = wasCompleted ? completedWeight : declinedWeight;
      if (weight === 0) continue;

      slugPenalty.set(slug, (slugPenalty.get(slug) ?? 0) + weight);

      if (exercise && wasCompleted) {
        familyPenalty.set(
          exercise.family,
          (familyPenalty.get(exercise.family) ?? 0) + weight * FAMILY_SPILL,
        );
      }
    }

    for (const slug of workout.completedSlugs) {
      const exercise = library.get(slug);
      if (exercise?.coreCategory && !recentCoreCategories.includes(exercise.coreCategory)) {
        recentCoreCategories.push(exercise.coreCategory);
      }
    }
  });

  for (const [key, value] of slugPenalty) slugPenalty.set(key, roundTo(value, 4));
  for (const [key, value] of familyPenalty) familyPenalty.set(key, roundTo(value, 4));

  return { slugPenalty, familyPenalty, recentCoreCategories };
}

/**
 * Core categories ordered by how long it has been since each was trained.
 *
 * Categories absent from recent history come first, in their canonical order,
 * which keeps rotation predictable rather than random.
 */
export function coreCategoryRotation(state: RotationState): CoreCategory[] {
  // Rank 0 = trained most recently. Categories absent from history rank last,
  // and sorting descending therefore puts "not trained recently" first.
  const rank = (category: CoreCategory): number => {
    const index = state.recentCoreCategories.indexOf(category);
    return index === -1 ? CORE_CATEGORIES.length : index;
  };

  return [...CORE_CATEGORIES].sort((a, b) => {
    const delta = rank(b) - rank(a);
    if (delta !== 0) return delta;
    return CORE_CATEGORIES.indexOf(a) - CORE_CATEGORIES.indexOf(b);
  });
}

/** Total rotation penalty for one exercise. */
export function rotationPenalty(state: RotationState, exercise: Exercise): number {
  return (
    (state.slugPenalty.get(exercise.slug) ?? 0) + (state.familyPenalty.get(exercise.family) ?? 0)
  );
}
