import { MUSCLE_GROUP_LABELS, WORKOUT_STATUS_LABELS } from '@/types/domain';
import { LOG_OUTCOME_LABELS } from '@/lib/workout-engine/logging';
import type { WorkoutLogInput } from '@/lib/workout-engine/types';

/** Builds the user-turn prompt for post-session analysis. */
export function buildAnalysisPrompt(input: WorkoutLogInput): string {
  const completed = new Set(input.completedNumbers);

  const poolLines = input.pool
    .map((item) => `${item.number}. ${item.name}${completed.has(item.number) ? '  [done]' : ''}`)
    .join('\n');

  const muscles =
    input.musclesTrained.length > 0
      ? input.musclesTrained.map((muscle) => MUSCLE_GROUP_LABELS[muscle]).join(', ')
      : 'none recorded';

  const extras: string[] = [];
  if (typeof input.perceivedDifficulty === 'number') {
    extras.push(`- Perceived difficulty: ${input.perceivedDifficulty}/10`);
  }
  if (typeof input.durationMinutes === 'number') {
    extras.push(`- Reported duration: ${input.durationMinutes} minutes`);
  }
  if (input.notes) extras.push(`- User notes: ${input.notes}`);

  return `## Workout

- Title: ${input.workoutTitle}
- Scheduled for: ${input.scheduledFor.toISOString()}
- Recorded status: ${WORKOUT_STATUS_LABELS[input.status]}
- Completed ${input.completedNumbers.length} of ${input.pool.length} options
- Muscle groups trained: ${muscles}
${extras.join('\n')}

## The pool as offered

${poolLines}

## Outcome options the user could choose from

${Object.values(LOG_OUTCOME_LABELS)
  .map((label) => `- ${label}`)
  .join('\n')}

Summarise this session.`;
}
