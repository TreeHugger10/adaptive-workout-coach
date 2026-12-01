import { unique } from '@/lib/utils';
import {
  MUSCLE_GROUP_LABELS,
  WORKOUT_STYLE_LABELS,
  type MuscleGroup,
  type WorkoutStyle,
} from '@/types/domain';
import { selectWorkoutPool, type SelectedExercise, type SelectionResult } from './select';
import type { GeneratedExercise, GeneratedWorkout, WorkoutGenerationInput } from './types';

/**
 * The deterministic workout generator.
 *
 * This is the product's floor, not a stub: with no API key, no network and no
 * provider configured, the app still produces a well-formed, equipment-correct,
 * coverage-aware workout. The AI layer is an enhancement on top of it.
 */

function titleCase(words: readonly string[]): string {
  return words
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(', ')
    .replace(/, ([^,]*)$/, ' & $1');
}

function styleLabel(style: WorkoutStyle): string {
  if (style === 'flexible_pool' || style === 'full_body' || style === 'mixed') return 'Full Body';
  if (style === 'upper_lower') return 'Upper / Lower';
  return WORKOUT_STYLE_LABELS[style];
}

export function buildTitle(style: WorkoutStyle, focusGroups: readonly MuscleGroup[]): string {
  if (focusGroups.length === 0) return `${styleLabel(style)} Session`;
  const labels = focusGroups.slice(0, 3).map((group) => MUSCLE_GROUP_LABELS[group]);
  return `${styleLabel(style)} - ${titleCase(labels)} Bias`;
}

/**
 * Plain-language explanation of the session.
 *
 * Deliberately avoids clinical or diagnostic language: it describes what the
 * programme did and why, and never claims that a muscle caused a symptom.
 */
export function buildReasoningSummary(
  selection: SelectionResult,
  input: WorkoutGenerationInput,
): string {
  const parts: string[] = [];

  const lastCompleted = input.recentWorkouts.find((workout) => workout.completedSlugs.length > 0);
  if (lastCompleted) {
    const library = new Map(input.allExercises.map((exercise) => [exercise.slug, exercise]));
    const previousGroups = unique(
      lastCompleted.completedSlugs.flatMap((slug) => library.get(slug)?.primaryMuscles ?? []),
    ).slice(0, 3);

    if (previousGroups.length > 0) {
      parts.push(
        `Your last session leaned on ${previousGroups
          .map((group) => MUSCLE_GROUP_LABELS[group].toLowerCase())
          .join(', ')}.`,
      );
    }
  } else {
    parts.push('This is a balanced starting session while the app learns your training pattern.');
  }

  if (selection.focusGroups.length > 0) {
    parts.push(
      `Today leans toward ${selection.focusGroups
        .map((group) => MUSCLE_GROUP_LABELS[group].toLowerCase())
        .join(', ')}.`,
    );
  }

  const coreCount = selection.exercises.filter(
    (item) => item.exercise.coreCategory !== null || item.exercise.category === 'core',
  ).length;
  if (coreCount > 0) {
    parts.push(`${coreCount} core option${coreCount === 1 ? '' : 's'} are included as usual.`);
  }

  if (selection.cardioLoad.explanation) parts.push(selection.cardioLoad.explanation);

  if (selection.runnerFocus) {
    const runnerCount = selection.exercises.filter(
      (item) => item.exercise.runnerSupport === 'key',
    ).length;
    if (runnerCount > 0) {
      parts.push('Runner-support work is in the mix to back up your running.');
    }
  }

  parts.push(
    `Pick any ${input.shape.targetCompleted.min}-${input.shape.targetCompleted.max} of the options below.`,
  );

  return parts.join(' ');
}

export function toGeneratedExercises(
  selected: readonly SelectedExercise[],
): GeneratedExercise[] {
  return selected.map((item, index) => ({
    number: index + 1,
    exerciseId: item.exercise.slug,
    name: item.exercise.name,
    sets: item.sets,
    reps: item.reps,
    muscleGroups: [...item.exercise.primaryMuscles],
    equipment: [...item.exercise.equipment],
    coreCategory: item.exercise.coreCategory,
    runnerSupport: item.exercise.runnerSupport,
  }));
}

/**
 * Builds a complete workout with no AI involvement.
 *
 * `warnings` carries anything the user should know, such as the AI provider
 * having been unreachable; the caller appends to it rather than throwing.
 */
export function generateWorkoutDeterministically(
  input: WorkoutGenerationInput,
  warnings: readonly string[] = [],
): GeneratedWorkout {
  const selection = selectWorkoutPool(input);

  if (selection.exercises.length === 0) {
    // Reachable only if every candidate was filtered out. Surfacing this as a
    // warning-bearing empty workout keeps the UI honest instead of crashing.
    return {
      title: 'No compatible exercises',
      reasoningSummary:
        'No exercises matched your current equipment and restrictions. Adjust them in Settings and we will rebuild your workout.',
      focusMuscleGroups: [],
      targetCompleted: input.shape.targetCompleted,
      exercises: [],
      source: 'deterministic',
      warnings: [...warnings, 'No compatible exercises were available.'],
    };
  }

  const exercises = toGeneratedExercises(selection.exercises);

  return {
    title: buildTitle(input.profile.workoutStyle, selection.focusGroups),
    reasoningSummary: buildReasoningSummary(selection, input),
    focusMuscleGroups: selection.focusGroups,
    targetCompleted: {
      min: Math.min(input.shape.targetCompleted.min, exercises.length),
      max: Math.min(input.shape.targetCompleted.max, exercises.length),
    },
    exercises,
    source: 'deterministic',
    warnings,
  };
}

/** Exposed for the AI prompt builder, which needs the same selection context. */
export function describeSelectionForPrompt(selection: SelectionResult): string {
  return selection.notes.join(' ');
}
