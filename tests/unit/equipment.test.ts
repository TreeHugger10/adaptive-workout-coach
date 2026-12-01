import { describe, expect, it } from 'vitest';
import { EXERCISE_LIBRARY, requireExercise } from '@/data/exercises';
import {
  cardioEquipment,
  effectiveEquipment,
  expandEquipment,
  filterCompatibleExercises,
  isExerciseCompatible,
} from '@/lib/workout-engine/equipment';

describe('expandEquipment', () => {
  it('always includes bodyweight', () => {
    expect(expandEquipment([]).has('bodyweight')).toBe(true);
    expect(expandEquipment(['barbell']).has('bodyweight')).toBe(true);
  });

  it('treats adjustable dumbbells as dumbbells', () => {
    const available = expandEquipment(['adjustable_dumbbells']);
    expect(available.has('dumbbells')).toBe(true);
  });

  it('expands a full commercial gym into its constituent equipment', () => {
    const available = expandEquipment(['full_commercial_gym']);
    for (const item of [
      'dumbbells',
      'barbell',
      'bench',
      'cable_machine',
      'machines',
      'squat_rack',
    ]) {
      expect(available.has(item as never)).toBe(true);
    }
  });

  it('does not infer anything from a home gym', () => {
    const available = expandEquipment(['home_gym']);
    expect(available.has('dumbbells')).toBe(false);
    expect(available.has('cable_machine')).toBe(false);
  });
});

describe('effectiveEquipment', () => {
  it('removes excluded equipment after expansion', () => {
    const available = effectiveEquipment(['full_commercial_gym'], ['machines', 'cable_machine']);
    expect(available.has('machines')).toBe(false);
    expect(available.has('cable_machine')).toBe(false);
    expect(available.has('dumbbells')).toBe(true);
  });

  it('never removes bodyweight', () => {
    const available = effectiveEquipment(['dumbbells'], ['bodyweight']);
    expect(available.has('bodyweight')).toBe(true);
  });
});

describe('isExerciseCompatible', () => {
  it('requires every listed piece of equipment', () => {
    const benchPress = requireExercise('dumbbell-bench-press');
    expect(isExerciseCompatible(benchPress, expandEquipment(['dumbbells']))).toBe(false);
    expect(isExerciseCompatible(benchPress, expandEquipment(['dumbbells', 'bench']))).toBe(true);
  });

  it('accepts bodyweight exercises with no equipment selected', () => {
    expect(isExerciseCompatible(requireExercise('plank'), expandEquipment([]))).toBe(true);
  });
});

describe('filterCompatibleExercises', () => {
  it('never returns an exercise needing equipment the user lacks', () => {
    const candidates = filterCompatibleExercises(EXERCISE_LIBRARY, {
      equipment: ['bodyweight', 'dumbbells'],
    });

    expect(candidates.length).toBeGreaterThan(20);
    for (const exercise of candidates) {
      for (const item of exercise.equipment) {
        expect(['bodyweight', 'dumbbells']).toContain(item);
      }
    }
  });

  it('excludes cable and band work for a dumbbell-only user', () => {
    const slugs = filterCompatibleExercises(EXERCISE_LIBRARY, {
      equipment: ['dumbbells'],
    }).map((exercise) => exercise.slug);

    expect(slugs).not.toContain('seated-cable-row');
    expect(slugs).not.toContain('band-seated-row');
    expect(slugs).not.toContain('lat-pulldown');
    expect(slugs).toContain('one-arm-dumbbell-row');
  });

  it('honours disliked exercises, blocked families and blocked muscle groups', () => {
    const candidates = filterCompatibleExercises(EXERCISE_LIBRARY, {
      equipment: ['full_commercial_gym'],
      excludedExerciseSlugs: ['barbell-back-squat'],
      excludedFamilies: ['deadlift'],
      excludedMuscleGroups: ['biceps'],
    });

    const slugs = candidates.map((exercise) => exercise.slug);
    expect(slugs).not.toContain('barbell-back-squat');
    expect(slugs).not.toContain('conventional-deadlift-barbell');
    expect(slugs).not.toContain('hammer-curl');
    // Biceps as a *secondary* mover is still allowed.
    expect(slugs).toContain('one-arm-dumbbell-row');
  });

  it('leaves a usable pool for a bodyweight-only user', () => {
    const candidates = filterCompatibleExercises(EXERCISE_LIBRARY, { equipment: ['bodyweight'] });
    expect(candidates.length).toBeGreaterThanOrEqual(12);
    expect(candidates.some((exercise) => exercise.coreCategory !== null)).toBe(true);
  });
});

describe('cardioEquipment', () => {
  it('reports only cardio machines', () => {
    expect(cardioEquipment(['dumbbells', 'treadmill'])).toEqual(['treadmill']);
    expect(cardioEquipment(['full_commercial_gym'])).toEqual([
      'treadmill',
      'stationary_bike',
      'elliptical',
    ]);
  });
});
