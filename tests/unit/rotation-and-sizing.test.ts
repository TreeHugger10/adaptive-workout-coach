import { describe, expect, it } from 'vitest';
import { EXERCISE_LIBRARY } from '@/data/exercises';
import {
  computeRotationState,
  coreCategoryRotation,
  EMPTY_ROTATION_STATE,
  rotationPenalty,
} from '@/lib/workout-engine/rotation';
import { fitShapeToCandidates, sessionShape } from '@/lib/workout-engine/sizing';
import { requireExercise } from '@/data/exercises';
import { makeRecentWorkout } from '../helpers/engine';

const library = new Map(EXERCISE_LIBRARY.map((exercise) => [exercise.slug, exercise]));

describe('computeRotationState', () => {
  it('penalises the exact exercise most, then its family', () => {
    const state = computeRotationState(
      [makeRecentWorkout({ completedSlugs: ['goblet-squat-dumbbell'] })],
      library,
    );

    const sameExercise = rotationPenalty(state, requireExercise('goblet-squat-dumbbell'));
    const sameFamily = rotationPenalty(state, requireExercise('dumbbell-squat'));
    const otherFamily = rotationPenalty(state, requireExercise('bodyweight-squat'));

    expect(sameExercise).toBeGreaterThan(sameFamily);
    expect(sameFamily).toBeGreaterThan(otherFamily);
    expect(otherFamily).toBe(0);
  });

  it('weights the most recent session more heavily', () => {
    const recent = computeRotationState(
      [makeRecentWorkout({ completedSlugs: ['push-up'] })],
      library,
    );
    const older = computeRotationState(
      [
        makeRecentWorkout({ id: 's1', completedSlugs: [] }),
        makeRecentWorkout({ id: 's2', completedSlugs: [] }),
        makeRecentWorkout({ id: 's3', completedSlugs: ['push-up'] }),
      ],
      library,
    );

    expect(rotationPenalty(recent, requireExercise('push-up'))).toBeGreaterThan(
      rotationPenalty(older, requireExercise('push-up')),
    );
  });

  it('penalises options the user is offered but keeps declining', () => {
    const state = computeRotationState(
      [
        makeRecentWorkout({
          id: 's1',
          poolSlugs: ['push-up', 'hammer-curl'],
          completedSlugs: ['push-up'],
        }),
      ],
      library,
    );

    const declined = rotationPenalty(state, requireExercise('hammer-curl'));
    expect(declined).toBeGreaterThan(0);
    expect(declined).toBeLessThan(rotationPenalty(state, requireExercise('push-up')));
  });

  it('accumulates declines across sessions', () => {
    const once = computeRotationState(
      [makeRecentWorkout({ poolSlugs: ['hammer-curl'], completedSlugs: [] })],
      library,
    );
    const thrice = computeRotationState(
      [
        makeRecentWorkout({ id: 's1', poolSlugs: ['hammer-curl'], completedSlugs: [] }),
        makeRecentWorkout({ id: 's2', poolSlugs: ['hammer-curl'], completedSlugs: [] }),
        makeRecentWorkout({ id: 's3', poolSlugs: ['hammer-curl'], completedSlugs: [] }),
      ],
      library,
    );

    expect(rotationPenalty(thrice, requireExercise('hammer-curl'))).toBeGreaterThan(
      rotationPenalty(once, requireExercise('hammer-curl')),
    );
  });

  it('records which core functions were trained', () => {
    const state = computeRotationState(
      [makeRecentWorkout({ completedSlugs: ['plank', 'side-plank'] })],
      library,
    );
    expect(state.recentCoreCategories).toContain('anti_extension');
    expect(state.recentCoreCategories).toContain('lateral_stability');
  });
});

describe('coreCategoryRotation', () => {
  it('prefers core functions that have not been trained recently', () => {
    const state = computeRotationState(
      [makeRecentWorkout({ completedSlugs: ['plank'] })],
      library,
    );
    const order = coreCategoryRotation(state);

    expect(order).toHaveLength(5);
    expect(order.at(-1)).toBe('anti_extension');
    expect(order[0]).not.toBe('anti_extension');
  });

  it('is stable when there is no history', () => {
    expect(coreCategoryRotation(EMPTY_ROTATION_STATE)).toEqual([
      'anti_extension',
      'anti_rotation',
      'lateral_stability',
      'trunk_flexion',
      'carry_bracing',
    ]);
  });

  it('orders multiple recent categories oldest-first', () => {
    const state = computeRotationState(
      // Most recent session first: anti-extension is the freshest.
      [
        makeRecentWorkout({ id: 's1', completedSlugs: ['plank'] }),
        makeRecentWorkout({ id: 's2', completedSlugs: ['side-plank'] }),
      ],
      library,
    );
    const order = coreCategoryRotation(state);

    expect(order.indexOf('lateral_stability')).toBeLessThan(order.indexOf('anti_extension'));
  });
});

describe('sessionShape', () => {
  it('offers fewer options and fewer sets for short sessions', () => {
    const short = sessionShape(15);
    expect(short.poolSize).toBe(6);
    expect(short.workingSets).toBe(2);
    expect(short.targetCompleted).toEqual({ min: 4, max: 5 });
    expect(short.coreSlots).toBe(2);
  });

  it('uses a ten-option pool for a standard session', () => {
    const standard = sessionShape(45);
    expect(standard.poolSize).toBe(10);
    expect(standard.workingSets).toBe(3);
    expect(standard.targetCompleted).toEqual({ min: 5, max: 7 });
    expect(standard.coreSlots).toBe(3);
  });

  it('uses fewer sets at thirty minutes than at forty-five', () => {
    expect(sessionShape(30).workingSets).toBeLessThan(sessionShape(45).workingSets);
  });

  it('scales up for long sessions', () => {
    expect(sessionShape(60).poolSize).toBe(11);
    expect(sessionShape(75).poolSize).toBe(12);
    expect(sessionShape(75).targetCompleted).toEqual({ min: 7, max: 9 });
  });

  it('reserves runner slots only when runner focus is on', () => {
    expect(sessionShape(45, { runnerFocus: false }).runnerSlots).toBe(0);
    expect(sessionShape(45, { runnerFocus: true }).runnerSlots).toBe(2);
  });

  it('clamps nonsensical session lengths', () => {
    expect(sessionShape(0).poolSize).toBeGreaterThan(0);
    expect(sessionShape(100_000).poolSize).toBe(12);
  });
});

describe('fitShapeToCandidates', () => {
  it('is a no-op when there are enough candidates', () => {
    const shape = sessionShape(45);
    expect(fitShapeToCandidates(shape, 40)).toEqual(shape);
  });

  it('shrinks the pool and target range to what is available', () => {
    const fitted = fitShapeToCandidates(sessionShape(45), 6);
    expect(fitted.poolSize).toBe(6);
    expect(fitted.targetCompleted.max).toBeLessThanOrEqual(6);
    expect(fitted.coreSlots).toBeGreaterThanOrEqual(1);
  });

  it('still asks for at least one exercise', () => {
    const fitted = fitShapeToCandidates(sessionShape(45), 0);
    expect(fitted.poolSize).toBe(1);
    expect(fitted.targetCompleted.min).toBe(1);
  });
});
