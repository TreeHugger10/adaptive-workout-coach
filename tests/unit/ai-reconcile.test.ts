import { describe, expect, it } from 'vitest';
import { requireExercise } from '@/data/exercises';
import { reconcileAiWorkout } from '@/lib/ai/reconcile';
import { aiWorkoutSchema, type AiWorkoutPayload } from '@/lib/ai/schemas';
import { selectWorkoutPool } from '@/lib/workout-engine/select';
import { buildInput } from '../helpers/engine';

/**
 * Reconciliation is the safety boundary between a model's proposal and what the
 * application will store, so it gets the most adversarial tests in the suite.
 */

const input = buildInput();
const selection = selectWorkoutPool(input);

function payloadFromEngine(overrides: Partial<AiWorkoutPayload> = {}): AiWorkoutPayload {
  return {
    title: 'Full Body - Posterior Bias',
    reasoningSummary: 'Your last session leaned on quads, so today leans on hamstrings and back.',
    focusMuscleGroups: ['hamstrings', 'mid_back'],
    exercises: selection.exercises.map((item, index) => ({
      number: index + 1,
      exerciseId: item.exercise.slug,
      sets: item.sets,
      reps: item.reps,
    })),
    ...overrides,
  };
}

function isCore(slug: string): boolean {
  const exercise = requireExercise(slug);
  return exercise.coreCategory !== null || exercise.category === 'core';
}

describe('reconcileAiWorkout', () => {
  it('accepts a well-formed response and keeps its copy', () => {
    const workout = reconcileAiWorkout(payloadFromEngine(), input, selection, 'anthropic');

    expect(workout.source).toBe('anthropic');
    expect(workout.title).toBe('Full Body - Posterior Bias');
    expect(workout.reasoningSummary).toMatch(/hamstrings/);
    expect(workout.exercises).toHaveLength(input.shape.poolSize);
    expect(workout.warnings).toEqual([]);
  });

  it('renumbers the pool contiguously regardless of what the model sent', () => {
    const payload = payloadFromEngine({
      exercises: selection.exercises.map((item, index) => ({
        number: (index + 1) * 7,
        exerciseId: item.exercise.slug,
        sets: 3,
        reps: '8-12',
      })),
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'openai');
    expect(workout.exercises.map((exercise) => exercise.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });

  it('takes display fields from the library, never from the model', () => {
    const payload = payloadFromEngine({
      exercises: [
        {
          number: 1,
          exerciseId: 'goblet-squat-dumbbell',
          name: 'Totally Made-Up Name',
          sets: 3,
          reps: '8-12',
          muscleGroups: ['biceps'],
          equipment: ['barbell'],
        },
        ...selection.exercises.slice(1).map((item, index) => ({
          number: index + 2,
          exerciseId: item.exercise.slug,
          sets: item.sets,
          reps: item.reps,
        })),
      ],
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'anthropic');
    const squat = workout.exercises.find((e) => e.exerciseId === 'goblet-squat-dumbbell');

    expect(squat?.name).toBe('Goblet Squat');
    expect(squat?.muscleGroups).toEqual(['quads', 'glutes']);
    expect(squat?.equipment).toEqual(['dumbbells']);
  });

  it('drops hallucinated exercises and replaces them from the engine', () => {
    const payload = payloadFromEngine({
      exercises: [
        { number: 1, exerciseId: 'jetpack-thrusters', sets: 3, reps: '8-12' },
        { number: 2, exerciseId: 'unicorn-press', sets: 3, reps: '8-12' },
        ...selection.exercises.slice(0, 8).map((item, index) => ({
          number: index + 3,
          exerciseId: item.exercise.slug,
          sets: item.sets,
          reps: item.reps,
        })),
      ],
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'openai');
    const slugs = workout.exercises.map((exercise) => exercise.exerciseId);

    expect(slugs).not.toContain('jetpack-thrusters');
    expect(slugs).not.toContain('unicorn-press');
    expect(workout.exercises).toHaveLength(input.shape.poolSize);
    expect(workout.warnings.join(' ')).toMatch(/not available to you/);
  });

  it('rejects a response that is mostly hallucinated', () => {
    const payload = payloadFromEngine({
      exercises: [
        { number: 1, exerciseId: 'made-up-one', sets: 3, reps: '8-12' },
        { number: 2, exerciseId: 'made-up-two', sets: 3, reps: '8-12' },
        { number: 3, exerciseId: 'made-up-three', sets: 3, reps: '8-12' },
        { number: 4, exerciseId: 'plank', sets: 3, reps: '30 sec' },
      ],
    });

    expect(() => reconcileAiWorkout(payload, input, selection, 'anthropic')).toThrow(
      /usable/,
    );
  });

  it('never accepts an exercise the user lacks equipment for', () => {
    // The user has bodyweight and dumbbells; a cable row is a real exercise but
    // not a candidate, so it must be treated exactly like a hallucination.
    const payload = payloadFromEngine({
      exercises: [
        { number: 1, exerciseId: 'seated-cable-row', sets: 3, reps: '10-12' },
        ...selection.exercises.slice(0, 9).map((item, index) => ({
          number: index + 2,
          exerciseId: item.exercise.slug,
          sets: item.sets,
          reps: item.reps,
        })),
      ],
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'openai');
    expect(workout.exercises.map((e) => e.exerciseId)).not.toContain('seated-cable-row');
    for (const exercise of workout.exercises) {
      for (const item of exercise.equipment) {
        expect(['bodyweight', 'dumbbells']).toContain(item);
      }
    }
  });

  it('removes duplicate exercises', () => {
    const payload = payloadFromEngine({
      exercises: [
        { number: 1, exerciseId: 'push-up', sets: 3, reps: '8-12' },
        { number: 2, exerciseId: 'push-up', sets: 3, reps: '8-12' },
        ...selection.exercises.slice(0, 8).map((item, index) => ({
          number: index + 3,
          exerciseId: item.exercise.slug,
          sets: item.sets,
          reps: item.reps,
        })),
      ],
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'anthropic');
    const slugs = workout.exercises.map((exercise) => exercise.exerciseId);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it('removes two exercises from the same movement family', () => {
    const payload = payloadFromEngine({
      exercises: [
        { number: 1, exerciseId: 'goblet-squat-dumbbell', sets: 3, reps: '8-12' },
        { number: 2, exerciseId: 'dumbbell-squat', sets: 3, reps: '8-12' },
        ...selection.exercises.slice(0, 8).map((item, index) => ({
          number: index + 3,
          exerciseId: item.exercise.slug,
          sets: item.sets,
          reps: item.reps,
        })),
      ],
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'openai');
    const families = workout.exercises.map(
      (exercise) => requireExercise(exercise.exerciseId).family,
    );
    expect(new Set(families).size).toBe(families.length);
  });

  it('adds core work when the model skipped it', () => {
    const nonCore = input.candidates.filter((exercise) => !isCore(exercise.slug)).slice(0, 10);
    expect(nonCore.length).toBe(10);

    const payload = payloadFromEngine({
      exercises: nonCore.map((exercise, index) => ({
        number: index + 1,
        exerciseId: exercise.slug,
        sets: 3,
        reps: exercise.defaultReps,
      })),
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'anthropic');
    const coreCount = workout.exercises.filter((exercise) =>
      isCore(exercise.exerciseId),
    ).length;

    expect(coreCount).toBeGreaterThanOrEqual(2);
    expect(workout.exercises).toHaveLength(input.shape.poolSize);
    expect(workout.warnings.join(' ')).toMatch(/core work was added/i);
  });

  it('tops up a short pool from the engine selection', () => {
    const payload = payloadFromEngine({
      exercises: selection.exercises.slice(0, 7).map((item, index) => ({
        number: index + 1,
        exerciseId: item.exercise.slug,
        sets: item.sets,
        reps: item.reps,
      })),
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'openai');
    expect(workout.exercises).toHaveLength(input.shape.poolSize);
  });

  it('trims an over-long pool to the requested size', () => {
    const extra = input.candidates.slice(0, 18);
    const payload = payloadFromEngine({
      exercises: extra.map((exercise, index) => ({
        number: index + 1,
        exerciseId: exercise.slug,
        sets: 3,
        reps: exercise.defaultReps,
      })),
    });

    const workout = reconcileAiWorkout(payload, input, selection, 'anthropic');
    expect(workout.exercises).toHaveLength(input.shape.poolSize);
  });

  it('falls back to engine focus groups when the model supplies none', () => {
    const workout = reconcileAiWorkout(
      payloadFromEngine({ focusMuscleGroups: [] }),
      input,
      selection,
      'openai',
    );
    expect(workout.focusMuscleGroups).toEqual(selection.focusGroups);
  });
});

describe('aiWorkoutSchema', () => {
  it('rejects a set count outside the allowed range', () => {
    const result = aiWorkoutSchema.safeParse({
      title: 'Test session',
      reasoningSummary: 'A long enough summary to satisfy the schema.',
      focusMuscleGroups: [],
      exercises: [{ number: 1, exerciseId: 'push-up', sets: 99, reps: '8-12' }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an exercise id that is not a slug', () => {
    const result = aiWorkoutSchema.safeParse({
      title: 'Test session',
      reasoningSummary: 'A long enough summary to satisfy the schema.',
      focusMuscleGroups: [],
      exercises: [
        { number: 1, exerciseId: 'DROP TABLE exercises;--', sets: 3, reps: '8-12' },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid muscle group', () => {
    const result = aiWorkoutSchema.safeParse({
      title: 'Test session',
      reasoningSummary: 'A long enough summary to satisfy the schema.',
      focusMuscleGroups: ['eyebrows'],
      exercises: [{ number: 1, exerciseId: 'push-up', sets: 3, reps: '8-12' }],
    });
    expect(result.success).toBe(false);
  });

  it('accepts and preserves a valid payload', () => {
    const result = aiWorkoutSchema.safeParse({
      title: 'Test session',
      reasoningSummary: 'A long enough summary to satisfy the schema.',
      focusMuscleGroups: ['chest'],
      exercises: [{ number: 1, exerciseId: 'push-up', sets: 3, reps: '8-12' }],
    });
    expect(result.success).toBe(true);
  });
});
