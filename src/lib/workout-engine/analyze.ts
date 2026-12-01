import { MUSCLE_GROUP_LABELS } from '@/types/domain';
import type { WorkoutAnalysis, WorkoutLogInput } from './types';

/**
 * Deterministic log analysis, used when no AI provider is configured or when a
 * provider call fails.
 *
 * Tone matters here: the product explicitly does not shame a skipped session.
 * The copy below is written to be matter-of-fact about what happened and
 * forward-looking about the next session.
 */
export function analyzeWorkoutLogDeterministically(input: WorkoutLogInput): WorkoutAnalysis {
  const completedCount = input.completedNumbers.length;
  const poolSize = input.pool.length;

  const muscleList = input.musclesTrained
    .slice(0, 4)
    .map((muscle) => MUSCLE_GROUP_LABELS[muscle].toLowerCase())
    .join(', ');

  const summary = (() => {
    if (input.status === 'SKIPPED') {
      return 'Logged as skipped. It is on the record and your next workout is adjusted accordingly.';
    }
    if (completedCount === 0) {
      return 'Logged with no exercises recorded.';
    }
    const scope =
      completedCount >= poolSize
        ? 'the full pool'
        : `${completedCount} of ${poolSize} options`;
    return muscleList
      ? `You worked through ${scope}, covering ${muscleList}.`
      : `You worked through ${scope}.`;
  })();

  const suggestions: string[] = [];

  if (input.status === 'SKIPPED') {
    suggestions.push('Your next session will favour the muscle groups this one would have covered.');
  } else if (completedCount > 0 && completedCount < poolSize) {
    suggestions.push('Options you passed on are less likely to reappear next time.');
  }

  if (typeof input.perceivedDifficulty === 'number') {
    if (input.perceivedDifficulty >= 8) {
      suggestions.push('That rated hard, so the next session keeps volume where it is.');
    } else if (input.perceivedDifficulty <= 3) {
      suggestions.push('That rated easy, so there is room to add load or a set.');
    }
  }

  suggestions.push('Muscle balance has been updated from what you logged.');

  return {
    summary,
    musclesTrained: input.musclesTrained,
    suggestions,
    source: 'deterministic',
  };
}
