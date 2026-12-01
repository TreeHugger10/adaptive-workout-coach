import { createRandom, roundTo } from '@/lib/utils';
import {
  MUSCLE_GROUP_LABELS,
  MUSCLE_GROUP_REGION,
  type CoreCategory,
  type Exercise,
  type ExerciseCategory,
  type MuscleGroup,
  type WorkoutStyle,
} from '@/types/domain';
import {
  computeMusclePriorities,
  exercisePriority,
  hasRunnerGoal,
  topFocusGroups,
  type MusclePriorities,
} from './bias';
import { adjustSetsForCardio, computeCardioLoad, type CardioLoad } from './cardio';
import { coreCategoryRotation, computeRotationState, rotationPenalty } from './rotation';
import type { WorkoutGenerationInput } from './types';

/**
 * Deterministic exercise selection.
 *
 * Given a pre-filtered candidate list and a coverage-derived priority map, this
 * builds the numbered pool the user picks from. It is the complete workout
 * generator on its own — the AI layer reorders and renames, it does not decide
 * what is safe or available.
 *
 * Selection runs in explicit passes so that the guarantees the product promises
 * are structural rather than emergent:
 *
 *   1. core slots      - core training is always present, rotated by function
 *   2. runner slots    - runner-support work for runners
 *   3. pattern slots   - a squat/lunge, a hinge, a push and a pull
 *   4. greedy fill     - highest priority remaining, respecting rotation
 *   5. relaxed fill    - only if caps left the pool short
 */

/** Buckets used to interleave the final list so any prefix stays balanced. */
const INTERLEAVE_BUCKETS: readonly (readonly ExerciseCategory[])[] = [
  ['squat', 'hinge', 'lunge'],
  ['horizontal_push', 'vertical_push'],
  ['horizontal_pull', 'vertical_pull'],
  ['core', 'carry'],
  ['calf_ankle', 'hip_stability', 'balance'],
  ['arm_isolation', 'shoulder_isolation'],
];

const PATTERN_GROUPS: readonly { readonly label: string; readonly categories: readonly ExerciseCategory[] }[] =
  [
    { label: 'squat or lunge', categories: ['squat', 'lunge'] },
    { label: 'hinge', categories: ['hinge'] },
    { label: 'upper-body push', categories: ['horizontal_push', 'vertical_push'] },
    { label: 'upper-body pull', categories: ['horizontal_pull', 'vertical_pull'] },
  ];

/** Styles for which the engine guarantees whole-body pattern coverage. */
const BALANCED_STYLES: readonly WorkoutStyle[] = [
  'flexible_pool',
  'full_body',
  'mixed',
  'traditional_routine',
  'strength_focused',
  'endurance_focused',
];

const RUNNER_BONUS: Record<Exercise['runnerSupport'], number> = {
  none: 0,
  supporting: 0.08,
  key: 0.22,
};

export interface SelectedExercise {
  readonly exercise: Exercise;
  readonly sets: number;
  readonly reps: string;
  readonly score: number;
  /** Why this one made the pool. Surfaced in docs and debugging, not the UI. */
  readonly reason: string;
}

export interface SelectionResult {
  readonly exercises: readonly SelectedExercise[];
  readonly priorities: MusclePriorities;
  readonly focusGroups: readonly MuscleGroup[];
  readonly cardioLoad: CardioLoad;
  readonly runnerFocus: boolean;
  /** Plain-language notes the deterministic summary and AI prompt both use. */
  readonly notes: readonly string[];
}

interface Scored {
  readonly exercise: Exercise;
  readonly score: number;
}

function isCoreOption(exercise: Exercise): boolean {
  return exercise.coreCategory !== null || exercise.category === 'core';
}

function bucketOf(category: ExerciseCategory): number {
  const index = INTERLEAVE_BUCKETS.findIndex((bucket) => bucket.includes(category));
  return index === -1 ? INTERLEAVE_BUCKETS.length : index;
}

/**
 * For an upper/lower split, decides which half this session is.
 *
 * Alternates against the previous session's dominant region so the split
 * actually alternates instead of drifting.
 */
function chooseSplitHalf(input: WorkoutGenerationInput): 'upper' | 'lower' {
  const library = new Map(input.allExercises.map((exercise) => [exercise.slug, exercise]));

  for (const workout of input.recentWorkouts) {
    let upper = 0;
    let lower = 0;
    for (const slug of workout.completedSlugs) {
      const exercise = library.get(slug);
      if (!exercise) continue;
      for (const muscle of exercise.primaryMuscles) {
        const region = MUSCLE_GROUP_REGION[muscle];
        if (region === 'upper_body') upper += 1;
        if (region === 'lower_body') lower += 1;
      }
    }
    if (upper === 0 && lower === 0) continue;
    return lower >= upper ? 'upper' : 'lower';
  }

  return 'lower';
}

function matchesHalf(exercise: Exercise, half: 'upper' | 'lower'): boolean {
  if (isCoreOption(exercise)) return true;
  const regions = exercise.primaryMuscles.map((muscle) => MUSCLE_GROUP_REGION[muscle]);
  if (half === 'upper') return regions.some((region) => region === 'upper_body');
  return regions.some((region) => region === 'lower_body' || region === 'core_stability');
}

export function selectWorkoutPool(input: WorkoutGenerationInput): SelectionResult {
  const { profile, shape, coverage, recentWorkouts, recentActivities, now } = input;

  const libraryMap = new Map(input.allExercises.map((exercise) => [exercise.slug, exercise]));
  const rotation = computeRotationState(recentWorkouts, libraryMap);
  const cardioLoad = computeCardioLoad(recentActivities, now);

  const runnerFocus =
    profile.runs || hasRunnerGoal(profile.goals) || profile.workoutStyle === 'runner_support';

  const priorities = computeMusclePriorities({
    coverage,
    goals: profile.goals,
    workoutStyle: profile.workoutStyle,
    cardioLoad,
    excludedMuscleGroups: profile.excludedMuscleGroups,
  });

  let candidates = [...input.candidates];
  const notes: string[] = [];

  if (profile.workoutStyle === 'upper_lower') {
    const half = chooseSplitHalf(input);
    const halved = candidates.filter((exercise) => matchesHalf(exercise, half));
    // Only commit to the split when it still leaves a workable pool.
    if (halved.length >= Math.min(shape.poolSize, 6)) {
      candidates = halved;
      notes.push(`Upper/lower split: this is a ${half}-body day.`);
    }
  }

  // Deterministic tie-break: same user, same date, same workout. Keeps the
  // engine reproducible (and therefore testable) while avoiding a fixed bias
  // toward whichever exercise happens to be first in the library.
  const random = createRandom(`${profile.userId}:${input.scheduledFor.toISOString().slice(0, 10)}`);
  const jitter = new Map<string, number>();
  for (const exercise of candidates) jitter.set(exercise.slug, random() * 0.02);

  const scored: Scored[] = candidates
    .map((exercise) => {
      const base = exercisePriority(priorities, exercise.primaryMuscles, exercise.secondaryMuscles);
      const penalty = rotationPenalty(rotation, exercise);
      const runnerBonus = runnerFocus ? RUNNER_BONUS[exercise.runnerSupport] : 0;
      const score = base - penalty + runnerBonus + (jitter.get(exercise.slug) ?? 0);
      return { exercise, score: roundTo(score, 5) };
    })
    .sort((a, b) => b.score - a.score);

  /* ------------------------------------------------------------ selection */

  const chosen: SelectedExercise[] = [];
  const chosenSlugs = new Set<string>();
  const usedFamilies = new Set<string>();
  const categoryCounts = new Map<ExerciseCategory, number>();
  const usedCoreCategories = new Set<CoreCategory>();

  const maxPerCategory = shape.poolSize >= 10 ? 2 : 1;

  const take = (
    candidate: Scored,
    reason: string,
    options: { readonly ignoreCategoryCap?: boolean; readonly ignoreFamily?: boolean } = {},
  ): boolean => {
    const { exercise } = candidate;
    if (chosenSlugs.has(exercise.slug)) return false;
    if (chosen.length >= shape.poolSize) return false;
    if (!options.ignoreFamily && usedFamilies.has(exercise.family)) return false;

    if (!options.ignoreCategoryCap && !isCoreOption(exercise)) {
      const count = categoryCounts.get(exercise.category) ?? 0;
      if (count >= maxPerCategory) return false;
    }

    const isAccessory =
      exercise.category === 'core' ||
      exercise.category === 'carry' ||
      exercise.category === 'balance';
    const baseSets = isAccessory
      ? Math.min(shape.workingSets, exercise.defaultSets)
      : shape.workingSets;
    const sets = adjustSetsForCardio(
      Math.max(2, baseSets),
      exercise.primaryMuscles,
      cardioLoad,
    );

    chosen.push({
      exercise,
      sets,
      reps: exercise.defaultReps,
      score: candidate.score,
      reason,
    });
    chosenSlugs.add(exercise.slug);
    usedFamilies.add(exercise.family);
    categoryCounts.set(exercise.category, (categoryCounts.get(exercise.category) ?? 0) + 1);
    if (exercise.coreCategory) usedCoreCategories.add(exercise.coreCategory);

    return true;
  };

  /* --- pass 1: core slots, rotated across the five core functions --------- */

  const coreOptions = scored.filter((candidate) => isCoreOption(candidate.exercise));
  const coreOrder = coreCategoryRotation(rotation);

  for (const category of coreOrder) {
    if (usedCoreCategories.size >= shape.coreSlots) break;
    const best = coreOptions.find(
      (candidate) =>
        candidate.exercise.coreCategory === category && !chosenSlugs.has(candidate.exercise.slug),
    );
    if (best) take(best, `core rotation: ${category}`);
  }

  // If distinct categories could not fill the quota, top up with any core work.
  for (const candidate of coreOptions) {
    const coreCount = chosen.filter((item) => isCoreOption(item.exercise)).length;
    if (coreCount >= shape.coreSlots) break;
    take(candidate, 'core quota top-up');
  }

  /* --- pass 2: runner-support slots -------------------------------------- */

  if (runnerFocus && shape.runnerSlots > 0) {
    let filled = chosen.filter((item) => item.exercise.runnerSupport === 'key').length;
    for (const candidate of scored) {
      if (filled >= shape.runnerSlots) break;
      if (candidate.exercise.runnerSupport !== 'key') continue;
      if (take(candidate, 'runner-support slot')) filled += 1;
    }
    if (filled > 0) {
      notes.push('Runner-support work (calves, soleus, tibialis, hips, single-leg) is included.');
    }
  }

  /* --- pass 3: whole-body pattern coverage ------------------------------- */

  if (BALANCED_STYLES.includes(profile.workoutStyle) && shape.poolSize >= 6) {
    for (const group of PATTERN_GROUPS) {
      if (chosen.length >= shape.poolSize) break;
      const covered = chosen.some((item) => group.categories.includes(item.exercise.category));
      if (covered) continue;
      const best = scored.find(
        (candidate) =>
          group.categories.includes(candidate.exercise.category) &&
          !chosenSlugs.has(candidate.exercise.slug),
      );
      if (best) take(best, `pattern coverage: ${group.label}`);
    }
  }

  /* --- pass 4: greedy fill ----------------------------------------------- */

  for (const candidate of scored) {
    if (chosen.length >= shape.poolSize) break;
    take(candidate, 'highest remaining priority');
  }

  /* --- pass 5: relaxed fill, only if caps left the pool short ------------- */

  if (chosen.length < shape.poolSize) {
    for (const candidate of scored) {
      if (chosen.length >= shape.poolSize) break;
      take(candidate, 'relaxed fill (limited candidate pool)', { ignoreCategoryCap: true });
    }
  }

  /* ------------------------------------------------------------- ordering */

  const ordered = interleave(chosen);

  const focusGroups = topFocusGroups(priorities, 4, { excludeCore: true });

  if (focusGroups.length > 0) {
    notes.unshift(
      `Biased toward ${focusGroups.map((group) => MUSCLE_GROUP_LABELS[group].toLowerCase()).join(', ')} based on recent coverage.`,
    );
  }
  if (cardioLoad.explanation) notes.push(cardioLoad.explanation);

  return {
    exercises: ordered,
    priorities,
    focusGroups,
    cardioLoad,
    runnerFocus,
    notes,
  };
}

/**
 * Round-robins the chosen exercises across movement buckets.
 *
 * The point is that the user picks a subset: if they only do the first five of
 * ten, those five should still be a sensible session rather than five squats.
 */
export function interleave(selected: readonly SelectedExercise[]): SelectedExercise[] {
  const buckets: SelectedExercise[][] = INTERLEAVE_BUCKETS.map(() => []);
  const overflow: SelectedExercise[] = [];

  for (const item of selected) {
    const index = bucketOf(item.exercise.category);
    if (index < buckets.length) buckets[index]!.push(item);
    else overflow.push(item);
  }

  for (const bucket of buckets) bucket.sort((a, b) => b.score - a.score);

  const result: SelectedExercise[] = [];
  let placed = 0;
  const total = selected.length;

  while (placed < total) {
    let movedThisRound = false;
    for (const bucket of buckets) {
      const next = bucket.shift();
      if (next) {
        result.push(next);
        placed += 1;
        movedThisRound = true;
      }
    }
    if (!movedThisRound) break;
  }

  return [...result, ...overflow];
}
