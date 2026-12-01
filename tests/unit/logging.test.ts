import { describe, expect, it } from 'vitest';
import { requireExercise } from '@/data/exercises';
import {
  deriveStatus,
  musclesTrained,
  parseExerciseNumbers,
  resolveCompletedNumbers,
  statusFromOutcome,
  type PoolItem,
} from '@/lib/workout-engine/logging';

const POOL: PoolItem[] = [
  { number: 1, exerciseId: 'goblet-squat-dumbbell', sets: 3, reps: '8-12' },
  { number: 2, exerciseId: 'dumbbell-floor-press', sets: 3, reps: '8-12' },
  { number: 3, exerciseId: 'one-arm-dumbbell-row', sets: 3, reps: '8-12 per side' },
  { number: 4, exerciseId: 'standing-calf-raise', sets: 3, reps: '15-20' },
  { number: 5, exerciseId: 'dead-bug', sets: 2, reps: '8-10 per side' },
  { number: 6, exerciseId: 'lateral-raise-dumbbell', sets: 3, reps: '12-15' },
  { number: 7, exerciseId: 'reverse-lunge-dumbbell', sets: 3, reps: '8-10 per side' },
  { number: 8, exerciseId: 'side-plank', sets: 2, reps: '20-40 sec per side' },
  { number: 9, exerciseId: 'hammer-curl', sets: 3, reps: '10-12' },
  { number: 10, exerciseId: 'hip-thrust-dumbbell', sets: 3, reps: '10-15' },
];

describe('parseExerciseNumbers', () => {
  it('parses the comma-separated form from the spec', () => {
    expect(parseExerciseNumbers('1, 3, 4, 5, 8, 10')).toEqual([1, 3, 4, 5, 8, 10]);
  });

  it('accepts the other shapes people actually type', () => {
    expect(parseExerciseNumbers('1 3 4')).toEqual([1, 3, 4]);
    expect(parseExerciseNumbers('1,3,4.')).toEqual([1, 3, 4]);
    expect(parseExerciseNumbers('2 and 5 and 9')).toEqual([2, 5, 9]);
  });

  it('de-duplicates and sorts', () => {
    expect(parseExerciseNumbers('5, 1, 5, 3')).toEqual([1, 3, 5]);
  });

  it('returns nothing for input with no numbers', () => {
    expect(parseExerciseNumbers('')).toEqual([]);
    expect(parseExerciseNumbers('none of them')).toEqual([]);
  });

  it('drops zero and negative values', () => {
    expect(parseExerciseNumbers('0, 2, -3')).toEqual([2, 3]);
  });
});

describe('resolveCompletedNumbers', () => {
  it('translates the spec example into real exercises', () => {
    const { completed, unknownNumbers } = resolveCompletedNumbers(POOL, [1, 3, 4, 5, 8, 10]);

    expect(unknownNumbers).toEqual([]);
    expect(completed.map((item) => item.exerciseId)).toEqual([
      'goblet-squat-dumbbell',
      'one-arm-dumbbell-row',
      'standing-calf-raise',
      'dead-bug',
      'side-plank',
      'hip-thrust-dumbbell',
    ]);
  });

  it('reports out-of-range numbers instead of silently dropping them', () => {
    const { completed, unknownNumbers } = resolveCompletedNumbers(POOL, [2, 11, 42]);
    expect(completed).toHaveLength(1);
    expect(unknownNumbers).toEqual([11, 42]);
  });

  it('de-duplicates repeated selections', () => {
    const { completed } = resolveCompletedNumbers(POOL, [3, 3, 3]);
    expect(completed).toHaveLength(1);
  });

  it('handles an empty selection', () => {
    expect(resolveCompletedNumbers(POOL, []).completed).toEqual([]);
  });
});

describe('musclesTrained', () => {
  it('derives the muscle groups behind a numeric selection', () => {
    const { completed } = resolveCompletedNumbers(POOL, [1, 3, 4, 5, 8, 10]);
    const exercises = completed.map((item) => requireExercise(item.exerciseId));
    const { primary, all } = musclesTrained(exercises);

    expect(primary).toContain('quads');
    expect(primary).toContain('glutes');
    expect(primary).toContain('mid_back');
    expect(primary).toContain('calves');
    expect(primary).toContain('core');
    expect(all.length).toBeGreaterThan(primary.length);
  });

  it('never lists a muscle as both primary and secondary', () => {
    const exercises = POOL.map((item) => requireExercise(item.exerciseId));
    const { primary, secondary } = musclesTrained(exercises);
    for (const muscle of secondary) {
      expect(primary).not.toContain(muscle);
    }
  });

  it('returns nothing for an empty selection', () => {
    expect(musclesTrained([])).toEqual({ primary: [], secondary: [], all: [] });
  });
});

describe('deriveStatus', () => {
  it('treats no completions as skipped', () => {
    expect(deriveStatus(10, 0, 5)).toBe('SKIPPED');
  });

  it('treats the whole pool as completed', () => {
    expect(deriveStatus(10, 10, 5)).toBe('COMPLETED');
  });

  it('treats hitting the target range as completed, since the pool is flexible', () => {
    expect(deriveStatus(10, 5, 5)).toBe('COMPLETED');
    expect(deriveStatus(10, 6, 5)).toBe('COMPLETED');
  });

  it('treats falling short of the target as partial', () => {
    expect(deriveStatus(10, 3, 5)).toBe('PARTIAL');
    expect(deriveStatus(10, 1, 5)).toBe('PARTIAL');
  });
});

describe('statusFromOutcome', () => {
  it('lets the user override to skipped', () => {
    expect(statusFromOutcome('skipped', 10, 4, 5)).toBe('SKIPPED');
    expect(statusFromOutcome('skipped', 10, 0, 5)).toBe('SKIPPED');
  });

  it('records "did something else" as partial when exercises were ticked', () => {
    expect(statusFromOutcome('different', 10, 3, 5)).toBe('PARTIAL');
    expect(statusFromOutcome('different', 10, 0, 5)).toBe('SKIPPED');
  });

  it('defers to the ticked numbers for completed and partial', () => {
    expect(statusFromOutcome('completed', 10, 6, 5)).toBe('COMPLETED');
    expect(statusFromOutcome('completed', 10, 2, 5)).toBe('PARTIAL');
    expect(statusFromOutcome('partial', 10, 7, 5)).toBe('COMPLETED');
  });
});
