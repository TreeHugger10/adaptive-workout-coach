import { describe, expect, it } from 'vitest';
import {
  CORE_PRIORITY_FLOOR,
  computeMusclePriorities,
  exercisePriority,
  hasRunnerGoal,
  topFocusGroups,
} from '@/lib/workout-engine/bias';
import { computeCardioLoad } from '@/lib/workout-engine/cardio';
import { computeMuscleCoverage } from '@/lib/workout-engine/coverage';
import { requireExercise } from '@/data/exercises';
import { makeActivity, NOW } from '../helpers/engine';

const emptyCoverage = computeMuscleCoverage([], NOW);

function coverageFor(slug: string, days = 0, repeats = 3) {
  const exercise = requireExercise(slug);
  return computeMuscleCoverage(
    Array.from({ length: repeats }, () => ({
      exercise,
      sets: 3,
      performedAt: new Date(NOW.getTime() - days * 86_400_000),
    })),
    NOW,
  );
}

describe('hasRunnerGoal', () => {
  it('detects the running-related goals', () => {
    expect(hasRunnerGoal(['race_5k'])).toBe(true);
    expect(hasRunnerGoal(['running_support'])).toBe(true);
    expect(hasRunnerGoal(['race_10k'])).toBe(true);
    expect(hasRunnerGoal(['strength', 'mobility'])).toBe(false);
  });
});

describe('computeMusclePriorities', () => {
  it('treats an untrained body as uniformly high priority', () => {
    const priorities = computeMusclePriorities({
      coverage: emptyCoverage,
      goals: ['general_fitness'],
      workoutStyle: 'flexible_pool',
    });

    expect(priorities.quads).toBe(1);
    expect(priorities.chest).toBe(1);
  });

  it('deprioritises a recently saturated muscle group', () => {
    const priorities = computeMusclePriorities({
      coverage: coverageFor('push-up'),
      goals: ['general_fitness'],
      workoutStyle: 'flexible_pool',
    });

    expect(priorities.chest).toBeLessThan(0.2);
    expect(priorities.hamstrings).toBe(1);
    expect(priorities.hamstrings).toBeGreaterThan(priorities.chest);
  });

  it('adds runner bonuses for running goals', () => {
    const plain = computeMusclePriorities({
      coverage: emptyCoverage,
      goals: ['general_fitness'],
      workoutStyle: 'flexible_pool',
    });
    const runner = computeMusclePriorities({
      coverage: emptyCoverage,
      goals: ['race_5k'],
      workoutStyle: 'flexible_pool',
    });

    expect(runner.soleus).toBeGreaterThan(plain.soleus);
    expect(runner.tibialis).toBeGreaterThan(plain.tibialis);
    expect(runner.hip_stability).toBeGreaterThan(plain.hip_stability);
  });

  it('applies the runner-support style multipliers', () => {
    const styled = computeMusclePriorities({
      coverage: emptyCoverage,
      goals: ['general_fitness'],
      workoutStyle: 'runner_support',
    });

    expect(styled.calves).toBeGreaterThan(1);
    expect(styled.biceps).toBeLessThan(1);
  });

  it('keeps core above the floor even when it was just trained', () => {
    const priorities = computeMusclePriorities({
      coverage: coverageFor('plank', 0, 6),
      goals: ['general_fitness'],
      workoutStyle: 'flexible_pool',
    });

    expect(priorities.core).toBe(CORE_PRIORITY_FLOOR);
  });

  it('keeps core above the floor after heavy cardio damping', () => {
    const priorities = computeMusclePriorities({
      coverage: coverageFor('plank', 0, 6),
      goals: ['race_10k'],
      workoutStyle: 'runner_support',
      cardioLoad: computeCardioLoad(
        [makeActivity({ intensity: 'hard', durationMinutes: 90, occurredAt: NOW })],
        NOW,
      ),
    });

    expect(priorities.core).toBeGreaterThanOrEqual(CORE_PRIORITY_FLOOR);
  });

  it('zeroes excluded muscle groups', () => {
    const priorities = computeMusclePriorities({
      coverage: emptyCoverage,
      goals: ['general_fitness'],
      workoutStyle: 'flexible_pool',
      excludedMuscleGroups: ['shoulders'],
    });

    expect(priorities.shoulders).toBe(0);
  });

  it('never produces a negative priority', () => {
    const priorities = computeMusclePriorities({
      coverage: coverageFor('goblet-squat-dumbbell', 0, 10),
      goals: ['general_fitness'],
      workoutStyle: 'runner_support',
      cardioLoad: computeCardioLoad(
        [makeActivity({ intensity: 'race', durationMinutes: 150, occurredAt: NOW })],
        NOW,
      ),
    });

    for (const value of Object.values(priorities)) {
      expect(value).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('topFocusGroups', () => {
  it('surfaces the most neglected groups first', () => {
    const priorities = computeMusclePriorities({
      coverage: coverageFor('push-up'),
      goals: ['general_fitness'],
      workoutStyle: 'flexible_pool',
    });

    const focus = topFocusGroups(priorities, 4, { excludeCore: true });
    expect(focus).not.toContain('chest');
    expect(focus).not.toContain('core');
    expect(focus).toHaveLength(4);
  });
});

describe('exercisePriority', () => {
  it('averages primary movers rather than summing them', () => {
    const priorities = computeMusclePriorities({
      coverage: emptyCoverage,
      goals: ['general_fitness'],
      workoutStyle: 'flexible_pool',
    });

    const squat = requireExercise('goblet-squat-dumbbell');
    const curl = requireExercise('hammer-curl');

    // Both average 1.0 across primaries; the squat edges ahead only via its
    // damped secondary contribution, not by touching more muscles.
    expect(exercisePriority(priorities, squat.primaryMuscles, squat.secondaryMuscles)).toBeLessThan(
      1.5,
    );
    expect(exercisePriority(priorities, curl.primaryMuscles, curl.secondaryMuscles)).toBeCloseTo(
      1,
      5,
    );
  });

  it('falls when the targeted muscles are already covered', () => {
    const priorities = computeMusclePriorities({
      coverage: coverageFor('push-up'),
      goals: ['general_fitness'],
      workoutStyle: 'flexible_pool',
    });

    const pressed = requireExercise('push-up');
    const rowed = requireExercise('one-arm-dumbbell-row');

    expect(
      exercisePriority(priorities, pressed.primaryMuscles, pressed.secondaryMuscles),
    ).toBeLessThan(exercisePriority(priorities, rowed.primaryMuscles, rowed.secondaryMuscles));
  });
});
