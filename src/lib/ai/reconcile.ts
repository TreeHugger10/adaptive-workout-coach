import { AppError } from '@/lib/errors';
import { clamp, unique } from '@/lib/utils';
import type { SelectionResult } from '@/lib/workout-engine/select';
import type {
  GeneratedExercise,
  GeneratedWorkout,
  WorkoutGenerationInput,
} from '@/lib/workout-engine/types';
import type { AiProviderId, Exercise } from '@/types/domain';
import type { AiWorkoutPayload } from './schemas';

/**
 * Reconciliation: deterministic guarantees applied over generative output.
 *
 * This is the boundary that makes the AI layer safe to depend on. A provider's
 * response is treated as a *proposal*. It is accepted only after:
 *
 *  - every exercise id resolves to a candidate the user can actually perform
 *  - duplicates, both by exercise and by movement family, are removed
 *  - the pool is the requested size, topped up from the deterministic selection
 *  - the core quota is met, substituting engine picks if the model skimped
 *  - sets are clamped and every display field is rehydrated from the library
 *
 * Anything the model got badly wrong is repaired and reported as a warning
 * rather than silently accepted or thrown away.
 */

/** Below this share of resolvable exercises, the response is not worth repairing. */
const MIN_VALID_SHARE = 0.6;

function isCoreOption(exercise: Exercise): boolean {
  return exercise.coreCategory !== null || exercise.category === 'core';
}

export interface ReconcileResult {
  readonly workout: GeneratedWorkout;
  readonly warnings: readonly string[];
}

export function reconcileAiWorkout(
  payload: AiWorkoutPayload,
  input: WorkoutGenerationInput,
  selection: SelectionResult,
  source: AiProviderId,
): GeneratedWorkout {
  const candidates = new Map(input.candidates.map((exercise) => [exercise.slug, exercise]));
  const warnings: string[] = [];

  const targetSize = Math.min(input.shape.poolSize, input.candidates.length);

  /* --- 1. resolve ids, dropping anything that is not a real candidate ----- */

  const proposed: Exercise[] = [];
  const seenSlugs = new Set<string>();
  let rejected = 0;

  for (const item of payload.exercises) {
    const exercise = candidates.get(item.exerciseId);
    if (!exercise) {
      rejected += 1;
      continue;
    }
    if (seenSlugs.has(exercise.slug)) continue;
    seenSlugs.add(exercise.slug);
    proposed.push(exercise);
  }

  if (payload.exercises.length === 0 || proposed.length / targetSize < MIN_VALID_SHARE) {
    throw new AppError(
      'AI_INVALID_OUTPUT',
      `AI returned ${proposed.length} usable of ${payload.exercises.length} exercises`,
    );
  }

  if (rejected > 0) {
    warnings.push(
      `${rejected} AI-suggested exercise${rejected === 1 ? '' : 's'} were not available to you and were replaced.`,
    );
  }

  /* --- 2. one exercise per movement family ------------------------------- */

  const usedFamilies = new Set<string>();
  let pool: Exercise[] = [];
  for (const exercise of proposed) {
    if (usedFamilies.has(exercise.family)) continue;
    usedFamilies.add(exercise.family);
    pool.push(exercise);
  }

  /* --- 3. top up from the deterministic selection ------------------------- */

  const engineOrder = selection.exercises.map((item) => item.exercise);

  const addFromEngine = (predicate: (exercise: Exercise) => boolean): boolean => {
    for (const exercise of engineOrder) {
      if (seenSlugs.has(exercise.slug)) continue;
      if (usedFamilies.has(exercise.family)) continue;
      if (!predicate(exercise)) continue;
      pool.push(exercise);
      seenSlugs.add(exercise.slug);
      usedFamilies.add(exercise.family);
      return true;
    }
    return false;
  };

  while (pool.length < targetSize) {
    if (!addFromEngine(() => true)) break;
  }

  if (pool.length > targetSize) pool = pool.slice(0, targetSize);

  /* --- 4. enforce the core quota ----------------------------------------- */

  const coreCandidateCount = input.candidates.filter(isCoreOption).length;
  const requiredCore = Math.min(input.shape.coreSlots, coreCandidateCount);

  let coreCount = pool.filter(isCoreOption).length;
  let substituted = 0;

  while (coreCount < requiredCore) {
    // Give up the last non-core slot, which is the lowest-priority one.
    let replaceIndex = -1;
    for (let index = pool.length - 1; index >= 0; index -= 1) {
      if (!isCoreOption(pool[index]!)) {
        replaceIndex = index;
        break;
      }
    }
    if (replaceIndex === -1) break;

    const removed = pool[replaceIndex]!;
    pool.splice(replaceIndex, 1);
    seenSlugs.delete(removed.slug);
    usedFamilies.delete(removed.family);

    if (!addFromEngine(isCoreOption)) {
      // No core option left to add; put the original back and stop.
      pool.splice(replaceIndex, 0, removed);
      seenSlugs.add(removed.slug);
      usedFamilies.add(removed.family);
      break;
    }

    // `addFromEngine` appends; move the new core option into the freed slot so
    // the model's ordering is otherwise preserved.
    const added = pool.pop()!;
    pool.splice(replaceIndex, 0, added);

    substituted += 1;
    coreCount = pool.filter(isCoreOption).length;
  }

  if (substituted > 0) {
    warnings.push('Core work was added to the AI suggestion to keep your core training regular.');
  }

  /* --- 5. hydrate, clamp and renumber ------------------------------------ */

  const repsBySlug = new Map(payload.exercises.map((item) => [item.exerciseId, item]));

  const exercises: GeneratedExercise[] = pool.map((exercise, index) => {
    const proposedItem = repsBySlug.get(exercise.slug);
    const engineItem = selection.exercises.find((item) => item.exercise.slug === exercise.slug);

    const sets = proposedItem
      ? clamp(Math.round(proposedItem.sets), 1, 6)
      : (engineItem?.sets ?? input.shape.workingSets);

    const reps = proposedItem?.reps?.trim() || engineItem?.reps || exercise.defaultReps;

    return {
      number: index + 1,
      exerciseId: exercise.slug,
      // Display fields always come from the library, never from the model.
      name: exercise.name,
      sets,
      reps,
      muscleGroups: [...exercise.primaryMuscles],
      equipment: [...exercise.equipment],
      coreCategory: exercise.coreCategory,
      runnerSupport: exercise.runnerSupport,
    };
  });

  const focusMuscleGroups =
    payload.focusMuscleGroups.length > 0
      ? unique(payload.focusMuscleGroups)
      : selection.focusGroups;

  return {
    title: payload.title.trim(),
    reasoningSummary: payload.reasoningSummary.trim(),
    focusMuscleGroups,
    targetCompleted: {
      min: Math.min(input.shape.targetCompleted.min, exercises.length),
      max: Math.min(input.shape.targetCompleted.max, exercises.length),
    },
    exercises,
    source,
    warnings,
  };
}
