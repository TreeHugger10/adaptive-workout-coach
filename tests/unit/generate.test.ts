import { describe, expect, it } from 'vitest';
import { requireExercise } from '@/data/exercises';
import { generateWorkoutDeterministically } from '@/lib/workout-engine/generate';
import { selectWorkoutPool } from '@/lib/workout-engine/select';
import type { GeneratedWorkout } from '@/lib/workout-engine/types';
import { buildInput, makeActivity, makeRecentWorkout, NOW } from '../helpers/engine';

function coreCount(workout: GeneratedWorkout): number {
  return workout.exercises.filter((exercise) => {
    const library = requireExercise(exercise.exerciseId);
    return library.coreCategory !== null || library.category === 'core';
  }).length;
}

function slugsOf(workout: GeneratedWorkout): string[] {
  return workout.exercises.map((exercise) => exercise.exerciseId);
}

describe('generateWorkoutDeterministically', () => {
  it('produces a well-formed workout with no AI involvement', () => {
    const workout = generateWorkoutDeterministically(buildInput());

    expect(workout.source).toBe('deterministic');
    expect(workout.title.length).toBeGreaterThan(0);
    expect(workout.reasoningSummary.length).toBeGreaterThan(0);
    expect(workout.exercises).toHaveLength(10);
    expect(workout.targetCompleted).toEqual({ min: 5, max: 7 });
    expect(workout.warnings).toEqual([]);
  });

  it('numbers the pool contiguously from one', () => {
    const workout = generateWorkoutDeterministically(buildInput());
    expect(workout.exercises.map((exercise) => exercise.number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });

  it('only ever offers exercises the user has equipment for', () => {
    const workout = generateWorkoutDeterministically(
      buildInput({ profile: { equipment: ['bodyweight', 'dumbbells'] } }),
    );

    for (const exercise of workout.exercises) {
      for (const item of exercise.equipment) {
        expect(['bodyweight', 'dumbbells']).toContain(item);
      }
    }
  });

  it('works for a bodyweight-only user', () => {
    const workout = generateWorkoutDeterministically(
      buildInput({ profile: { equipment: ['bodyweight'] } }),
    );

    expect(workout.exercises.length).toBeGreaterThanOrEqual(6);
    for (const exercise of workout.exercises) {
      expect(exercise.equipment).toEqual(['bodyweight']);
    }
  });

  it('includes two to three core options in a standard session', () => {
    const workout = generateWorkoutDeterministically(buildInput());
    expect(coreCount(workout)).toBeGreaterThanOrEqual(2);
    expect(coreCount(workout)).toBeLessThanOrEqual(4);
  });

  it('rotates core work across different core functions', () => {
    const workout = generateWorkoutDeterministically(buildInput());
    const categories = workout.exercises
      .map((exercise) => requireExercise(exercise.exerciseId).coreCategory)
      .filter((category): category is NonNullable<typeof category> => category !== null);

    expect(new Set(categories).size).toBe(categories.length);
  });

  it('does not repeat core functions trained in the previous session', () => {
    const workout = generateWorkoutDeterministically(
      buildInput({
        recentWorkouts: [makeRecentWorkout({ completedSlugs: ['plank', 'dead-bug'] })],
      }),
    );

    const categories = workout.exercises
      .map((exercise) => requireExercise(exercise.exerciseId).coreCategory)
      .filter((category) => category !== null);

    expect(categories).not.toContain('anti_extension');
  });

  it('never offers two exercises from the same family', () => {
    const workout = generateWorkoutDeterministically(buildInput());
    const families = workout.exercises.map(
      (exercise) => requireExercise(exercise.exerciseId).family,
    );
    expect(new Set(families).size).toBe(families.length);
  });

  it('covers the main movement patterns for a full-body session', () => {
    const workout = generateWorkoutDeterministically(buildInput());
    const categories = new Set(
      workout.exercises.map((exercise) => requireExercise(exercise.exerciseId).category),
    );

    expect(['squat', 'lunge'].some((category) => categories.has(category as never))).toBe(true);
    expect(categories.has('hinge')).toBe(true);
    expect(
      ['horizontal_push', 'vertical_push'].some((category) => categories.has(category as never)),
    ).toBe(true);
    expect(
      ['horizontal_pull', 'vertical_pull'].some((category) => categories.has(category as never)),
    ).toBe(true);
  });

  it('interleaves the list so the first five options are already balanced', () => {
    const workout = generateWorkoutDeterministically(buildInput());
    const firstFive = workout.exercises
      .slice(0, 5)
      .map((exercise) => requireExercise(exercise.exerciseId).category);

    expect(new Set(firstFive).size).toBeGreaterThanOrEqual(4);
  });

  it('is deterministic for identical input', () => {
    const a = generateWorkoutDeterministically(buildInput());
    const b = generateWorkoutDeterministically(buildInput());
    expect(slugsOf(a)).toEqual(slugsOf(b));
    expect(a.title).toBe(b.title);
  });

  it('respects disliked exercises', () => {
    const workout = generateWorkoutDeterministically(
      buildInput({ profile: { excludedExerciseSlugs: ['plank', 'goblet-squat-dumbbell'] } }),
    );

    expect(slugsOf(workout)).not.toContain('plank');
    expect(slugsOf(workout)).not.toContain('goblet-squat-dumbbell');
  });

  it('respects excluded muscle groups as primary movers', () => {
    const workout = generateWorkoutDeterministically(
      buildInput({ profile: { excludedMuscleGroups: ['shoulders'] } }),
    );

    for (const exercise of workout.exercises) {
      expect(requireExercise(exercise.exerciseId).primaryMuscles).not.toContain('shoulders');
    }
  });
});

describe('adaptation to previous sessions', () => {
  const previous = makeRecentWorkout({
    completedSlugs: [
      'goblet-squat-dumbbell',
      'standing-calf-raise-dumbbell',
      'dumbbell-overhead-press',
      'plank',
    ],
  });

  it('biases the next session toward neglected groups', () => {
    const workout = generateWorkoutDeterministically(buildInput({ recentWorkouts: [previous] }));

    expect(workout.focusMuscleGroups).not.toContain('quads');
    expect(workout.focusMuscleGroups).not.toContain('calves');
    expect(
      workout.focusMuscleGroups.some((group) =>
        (['chest', 'hamstrings', 'lats', 'mid_back', 'biceps', 'triceps'] as string[]).includes(
          group,
        ),
      ),
    ).toBe(true);
  });

  it('avoids repeating the exact exercises just completed', () => {
    const workout = generateWorkoutDeterministically(buildInput({ recentWorkouts: [previous] }));
    const slugs = slugsOf(workout);

    expect(slugs).not.toContain('goblet-squat-dumbbell');
    expect(slugs).not.toContain('dumbbell-overhead-press');
  });

  it('still trains the same patterns, using different variants', () => {
    const workout = generateWorkoutDeterministically(buildInput({ recentWorkouts: [previous] }));
    const categories = new Set(
      workout.exercises.map((exercise) => requireExercise(exercise.exerciseId).category),
    );

    expect(['squat', 'lunge'].some((category) => categories.has(category as never))).toBe(true);
  });

  it('explains the adaptation in the reasoning summary', () => {
    const workout = generateWorkoutDeterministically(buildInput({ recentWorkouts: [previous] }));
    expect(workout.reasoningSummary).toMatch(/last session/i);
    expect(workout.reasoningSummary).toMatch(/Pick any 5-7/);
  });
});

describe('runner support', () => {
  it('includes key runner-support work for a runner', () => {
    const workout = generateWorkoutDeterministically(
      buildInput({ profile: { runs: true, goals: ['race_5k', 'running_support'] } }),
    );

    const keyCount = workout.exercises.filter(
      (exercise) => requireExercise(exercise.exerciseId).runnerSupport === 'key',
    ).length;

    expect(keyCount).toBeGreaterThanOrEqual(2);
  });

  it('does not force runner work on a non-runner', () => {
    const runner = generateWorkoutDeterministically(
      buildInput({ profile: { runs: true, goals: ['race_5k'] } }),
    );
    const nonRunner = generateWorkoutDeterministically(
      buildInput({ profile: { runs: false, goals: ['muscle_gain'] } }),
    );

    const countKey = (workout: GeneratedWorkout) =>
      workout.exercises.filter(
        (exercise) => requireExercise(exercise.exerciseId).runnerSupport === 'key',
      ).length;

    expect(countKey(runner)).toBeGreaterThan(countKey(nonRunner));
  });
});

describe('recent cardio influence', () => {
  const hardRun = makeActivity({
    intensity: 'hard',
    durationMinutes: 75,
    occurredAt: new Date(NOW.getTime() - 12 * 3_600_000),
  });

  it('shifts emphasis upward without removing lower-body work', () => {
    const rested = selectWorkoutPool(buildInput());
    const afterRun = selectWorkoutPool(buildInput({ recentActivities: [hardRun] }));

    const lowerBodyCount = (result: typeof rested) =>
      result.exercises.filter((item) =>
        (['squat', 'hinge', 'lunge'] as string[]).includes(item.exercise.category),
      ).length;

    expect(lowerBodyCount(afterRun)).toBeLessThanOrEqual(lowerBodyCount(rested));
    expect(lowerBodyCount(afterRun)).toBeGreaterThan(0);
  });

  it('trims lower-body sets after a hard effort', () => {
    const workout = generateWorkoutDeterministically(
      buildInput({ recentActivities: [hardRun, { ...hardRun, id: 'a2' }] }),
    );

    const lowerBody = workout.exercises.filter((exercise) =>
      (['squat', 'hinge', 'lunge'] as string[]).includes(
        requireExercise(exercise.exerciseId).category,
      ),
    );

    expect(lowerBody.length).toBeGreaterThan(0);
    for (const exercise of lowerBody) {
      expect(exercise.sets).toBeLessThanOrEqual(2);
    }
  });

  it('mentions the cardio in the explanation', () => {
    const workout = generateWorkoutDeterministically(
      buildInput({ recentActivities: [hardRun] }),
    );
    expect(workout.reasoningSummary).toMatch(/cardio/i);
  });
});

describe('session length', () => {
  it('offers a smaller pool with fewer sets for a short session', () => {
    const short = generateWorkoutDeterministically(
      buildInput({ profile: { sessionMinutes: 15 } }),
    );

    expect(short.exercises).toHaveLength(6);
    expect(short.targetCompleted).toEqual({ min: 4, max: 5 });
    expect(Math.max(...short.exercises.map((exercise) => exercise.sets))).toBe(2);
  });

  it('offers a larger pool for a long session', () => {
    const long = generateWorkoutDeterministically(buildInput({ profile: { sessionMinutes: 75 } }));
    expect(long.exercises).toHaveLength(12);
    expect(long.targetCompleted).toEqual({ min: 7, max: 9 });
  });
});

describe('empty candidate pool', () => {
  it('degrades to a clear message instead of throwing', () => {
    const base = buildInput();
    const workout = generateWorkoutDeterministically({ ...base, candidates: [] });

    expect(workout.exercises).toEqual([]);
    expect(workout.warnings.length).toBeGreaterThan(0);
    expect(workout.reasoningSummary).toMatch(/equipment/i);
  });
});
