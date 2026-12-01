import { describe, expect, it } from 'vitest';
import {
  adjustSetsForCardio,
  applyCardioToPriorities,
  computeCardioLoad,
  NO_CARDIO_LOAD,
} from '@/lib/workout-engine/cardio';
import { MUSCLE_GROUPS, type MuscleGroup } from '@/types/domain';
import { makeActivity, NOW } from '../helpers/engine';

function flatPriorities(value = 1): Record<MuscleGroup, number> {
  return Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, value])) as Record<
    MuscleGroup,
    number
  >;
}

describe('computeCardioLoad', () => {
  it('reports no load when there is no recent cardio', () => {
    expect(computeCardioLoad([], NOW)).toEqual(NO_CARDIO_LOAD);
  });

  it('ignores cardio that does not load the legs', () => {
    const load = computeCardioLoad(
      [makeActivity({ type: 'swimming', intensity: 'hard', durationMinutes: 60 })],
      NOW,
    );
    expect(load.score).toBe(0);
    expect(load.lowerBodyDamping).toBe(1);
  });

  it('ignores cardio older than the decay window', () => {
    const load = computeCardioLoad(
      [makeActivity({ occurredAt: new Date(NOW.getTime() - 5 * 86_400_000) })],
      NOW,
    );
    expect(load.score).toBe(0);
  });

  it('weights a long hard run today far above an easy walk', () => {
    const hard = computeCardioLoad(
      [makeActivity({ intensity: 'hard', durationMinutes: 75, occurredAt: NOW })],
      NOW,
    );
    const easy = computeCardioLoad(
      [makeActivity({ type: 'walk', intensity: 'easy', durationMinutes: 20, occurredAt: NOW })],
      NOW,
    );

    expect(hard.score).toBeGreaterThan(easy.score);
    expect(hard.shiftEmphasisUpward).toBe(true);
    expect(hard.reduceLowerBodySets).toBe(true);
    expect(easy.shiftEmphasisUpward).toBe(false);
  });

  it('decays by day so yesterday counts less than today', () => {
    const today = computeCardioLoad([makeActivity({ occurredAt: NOW })], NOW);
    const yesterday = computeCardioLoad(
      [makeActivity({ occurredAt: new Date(NOW.getTime() - 86_400_000) })],
      NOW,
    );

    expect(today.score).toBeGreaterThan(yesterday.score);
  });

  it('never damps lower body below the documented floor', () => {
    const load = computeCardioLoad(
      [
        makeActivity({ intensity: 'race', durationMinutes: 180, occurredAt: NOW }),
        makeActivity({ id: 'a2', intensity: 'hard', durationMinutes: 120, occurredAt: NOW }),
      ],
      NOW,
    );
    expect(load.lowerBodyDamping).toBe(0.4);
    expect(load.lowerBodyDamping).toBeGreaterThan(0);
  });

  it('explains itself in plain language', () => {
    const load = computeCardioLoad(
      [makeActivity({ intensity: 'hard', durationMinutes: 60, occurredAt: NOW })],
      NOW,
    );
    expect(load.explanation).toContain('hard run today');
    expect(load.explanation).toMatch(/dialled back rather than removed/);
  });
});

describe('applyCardioToPriorities', () => {
  it('leaves priorities untouched when rested', () => {
    const priorities = flatPriorities();
    expect(applyCardioToPriorities(priorities, NO_CARDIO_LOAD)).toEqual(priorities);
  });

  it('reduces lower body without zeroing it', () => {
    const load = computeCardioLoad(
      [makeActivity({ intensity: 'hard', durationMinutes: 75, occurredAt: NOW })],
      NOW,
    );
    const adjusted = applyCardioToPriorities(flatPriorities(), load);

    expect(adjusted.quads).toBeLessThan(1);
    expect(adjusted.quads).toBeGreaterThan(0);
    expect(adjusted.calves).toBeLessThan(1);
  });

  it('shifts emphasis to upper body and core after a hard effort', () => {
    const load = computeCardioLoad(
      [makeActivity({ intensity: 'hard', durationMinutes: 75, occurredAt: NOW })],
      NOW,
    );
    const adjusted = applyCardioToPriorities(flatPriorities(), load);

    expect(adjusted.chest).toBeGreaterThan(1);
    expect(adjusted.core).toBeGreaterThan(1);
    expect(adjusted.hip_stability).toBeGreaterThan(1);
    expect(adjusted.chest).toBeGreaterThan(adjusted.quads);
  });
});

describe('adjustSetsForCardio', () => {
  it('trims lower-body sets only after heavy cardio', () => {
    const heavy = computeCardioLoad(
      [makeActivity({ intensity: 'hard', durationMinutes: 90, occurredAt: NOW })],
      NOW,
    );
    expect(adjustSetsForCardio(3, ['quads'], heavy)).toBe(2);
    expect(adjustSetsForCardio(3, ['chest'], heavy)).toBe(3);
  });

  it('never drops below two working sets', () => {
    const heavy = computeCardioLoad(
      [makeActivity({ intensity: 'race', durationMinutes: 180, occurredAt: NOW })],
      NOW,
    );
    expect(adjustSetsForCardio(2, ['glutes'], heavy)).toBe(2);
  });

  it('is a no-op when rested', () => {
    expect(adjustSetsForCardio(3, ['quads'], NO_CARDIO_LOAD)).toBe(3);
  });
});
