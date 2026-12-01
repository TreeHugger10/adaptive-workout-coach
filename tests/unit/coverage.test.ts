import { describe, expect, it } from 'vitest';
import { requireExercise } from '@/data/exercises';
import {
  COVERAGE_WINDOW_DAYS,
  PRIMARY_POINTS,
  SATURATION_SCORE,
  SECONDARY_POINTS,
  computeMuscleCoverage,
  levelForNormalized,
  rankByNeed,
  recencyWeight,
  summariseLevels,
  toCoverageMap,
  volumeWeight,
  type CoverageContribution,
} from '@/lib/workout-engine/coverage';
import { MUSCLE_GROUPS } from '@/types/domain';

const NOW = new Date('2026-03-16T12:00:00.000Z');

function daysAgo(days: number): Date {
  return new Date(NOW.getTime() - days * 86_400_000);
}

function contribution(slug: string, days: number, sets = 3): CoverageContribution {
  return { exercise: requireExercise(slug), sets, performedAt: daysAgo(days) };
}

describe('recencyWeight', () => {
  it('applies the documented decay bands', () => {
    expect(recencyWeight(0)).toBe(1);
    expect(recencyWeight(3)).toBe(1);
    expect(recencyWeight(4)).toBe(0.7);
    expect(recencyWeight(7)).toBe(0.7);
    expect(recencyWeight(8)).toBe(0.4);
    expect(recencyWeight(14)).toBe(0.4);
  });

  it('expires anything past the window', () => {
    expect(recencyWeight(15)).toBe(0);
    expect(recencyWeight(90)).toBe(0);
  });

  it('ignores negative ages', () => {
    expect(recencyWeight(-1)).toBe(0);
  });
});

describe('volumeWeight', () => {
  it('centres on three working sets', () => {
    expect(volumeWeight(3)).toBe(1);
  });

  it('clamps extremes so one session cannot dominate', () => {
    expect(volumeWeight(1)).toBe(0.5);
    expect(volumeWeight(12)).toBe(1.5);
  });

  it('returns zero for nonsensical set counts', () => {
    expect(volumeWeight(0)).toBe(0);
    expect(volumeWeight(Number.NaN)).toBe(0);
  });
});

describe('computeMuscleCoverage', () => {
  it('returns every muscle group even with no history', () => {
    const scores = computeMuscleCoverage([], NOW);
    expect(scores).toHaveLength(MUSCLE_GROUPS.length);
    expect(scores.every((score) => score.level === 'not_recent')).toBe(true);
    expect(scores.every((score) => score.daysSinceLastTrained === null)).toBe(true);
  });

  it('credits primary movers more than secondary movers', () => {
    // Goblet squat: primary quads/glutes, secondary core/upper_back.
    const scores = computeMuscleCoverage([contribution('goblet-squat-dumbbell', 0)], NOW);
    const map = toCoverageMap(scores);

    expect(map.quads.score).toBe(PRIMARY_POINTS);
    expect(map.upper_back.score).toBe(SECONDARY_POINTS);
    expect(map.quads.score).toBeGreaterThan(map.upper_back.score);
  });

  it('decays older sessions', () => {
    const recent = toCoverageMap(computeMuscleCoverage([contribution('push-up', 1)], NOW));
    const older = toCoverageMap(computeMuscleCoverage([contribution('push-up', 10)], NOW));

    expect(recent.chest.score).toBe(2);
    expect(older.chest.score).toBeCloseTo(0.8, 5);
    expect(older.chest.score).toBeLessThan(recent.chest.score);
  });

  it('drops contributions outside the window entirely', () => {
    const scores = toCoverageMap(
      computeMuscleCoverage([contribution('push-up', COVERAGE_WINDOW_DAYS + 1)], NOW),
    );
    expect(scores.chest.score).toBe(0);
    expect(scores.chest.level).toBe('not_recent');
  });

  it('accumulates across sessions and scales by set count', () => {
    const scores = toCoverageMap(
      computeMuscleCoverage(
        [contribution('push-up', 0, 3), contribution('dumbbell-floor-press', 2, 6)],
        NOW,
      ),
      );

    // 2 points at weight 1, plus 2 points at volume weight 1.5.
    expect(scores.chest.score).toBeCloseTo(2 + 3, 5);
  });

  it('reports the most recent day a muscle was trained', () => {
    const scores = toCoverageMap(
      computeMuscleCoverage([contribution('push-up', 6), contribution('push-up', 2)], NOW),
    );
    expect(scores.chest.daysSinceLastTrained).toBe(2);
  });

  it('maps scores onto the four reported levels', () => {
    const saturated = toCoverageMap(
      computeMuscleCoverage(
        [
          contribution('push-up', 0),
          contribution('dumbbell-floor-press', 0),
          contribution('incline-push-up', 0),
        ],
        NOW,
      ),
    );
    expect(saturated.chest.normalized).toBe(1);
    expect(saturated.chest.level).toBe('high');

    const light = toCoverageMap(computeMuscleCoverage([contribution('push-up', 12, 1)], NOW));
    expect(light.chest.level).toBe('low');
  });

  it('never exceeds a normalized value of 1', () => {
    const many = Array.from({ length: 20 }, () => contribution('push-up', 0, 6));
    const scores = toCoverageMap(computeMuscleCoverage(many, NOW));
    expect(scores.chest.normalized).toBe(1);
    expect(scores.chest.score).toBeGreaterThan(SATURATION_SCORE);
  });
});

describe('levelForNormalized', () => {
  it('distinguishes "no data" from "low"', () => {
    expect(levelForNormalized(0, 0)).toBe('not_recent');
    expect(levelForNormalized(0.1, 0.6)).toBe('low');
    expect(levelForNormalized(0.5, 3)).toBe('moderate');
    expect(levelForNormalized(0.9, 5.4)).toBe('high');
  });
});

describe('rankByNeed', () => {
  it('puts the least-covered groups first', () => {
    const scores = computeMuscleCoverage(
      [contribution('goblet-squat-dumbbell', 0), contribution('goblet-squat-dumbbell', 1)],
      NOW,
    );
    const ranked = rankByNeed(scores);

    expect(ranked[0]!.normalized).toBe(0);
    expect(ranked.at(-1)!.muscleGroup === 'quads' || ranked.at(-1)!.muscleGroup === 'glutes').toBe(
      true,
    );
  });
});

describe('summariseLevels', () => {
  it('counts every group exactly once', () => {
    const counts = summariseLevels(computeMuscleCoverage([contribution('push-up', 0)], NOW));
    const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
    expect(total).toBe(MUSCLE_GROUPS.length);
  });
});
