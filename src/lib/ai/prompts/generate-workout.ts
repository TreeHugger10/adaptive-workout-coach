import { CORE_CATEGORY_LABELS, MUSCLE_GROUP_LABELS, type Exercise } from '@/types/domain';
import { toCoverageMap } from '@/lib/workout-engine/coverage';
import type { SelectionResult } from '@/lib/workout-engine/select';
import type { WorkoutGenerationInput } from '@/lib/workout-engine/types';

/**
 * Builds the user-turn prompt for workout generation.
 *
 * Everything the model needs is supplied explicitly: the filtered candidates,
 * the coverage summary, the rotation history and the session shape. Nothing is
 * left for the model to infer about safety or availability, because a prompt is
 * not an enforcement mechanism.
 */

function formatCandidate(exercise: Exercise): string {
  const parts = [
    `- ${exercise.slug}`,
    `"${exercise.name}"`,
    `pattern=${exercise.category}`,
    `family=${exercise.family}`,
    `primary=${exercise.primaryMuscles.join('/')}`,
  ];

  if (exercise.secondaryMuscles.length > 0) {
    parts.push(`secondary=${exercise.secondaryMuscles.join('/')}`);
  }
  if (exercise.coreCategory) parts.push(`core=${exercise.coreCategory}`);
  if (exercise.runnerSupport !== 'none') parts.push(`runner=${exercise.runnerSupport}`);
  parts.push(`defaultReps="${exercise.defaultReps}"`);

  return parts.join(' ');
}

function formatCoverage(input: WorkoutGenerationInput): string {
  const map = toCoverageMap(input.coverage);
  return input.coverage
    .map((score) => {
      const label = MUSCLE_GROUP_LABELS[score.muscleGroup];
      const days = map[score.muscleGroup].daysSinceLastTrained;
      const recency = days === null ? 'not in the last 14 days' : `last trained ${days}d ago`;
      return `- ${label}: ${score.level.replace('_', ' ')} (${recency})`;
    })
    .join('\n');
}

function formatHistory(input: WorkoutGenerationInput): string {
  if (input.recentWorkouts.length === 0) {
    return 'No previous sessions on record. This is a balanced first session.';
  }

  const library = new Map(input.allExercises.map((exercise) => [exercise.slug, exercise]));

  return input.recentWorkouts
    .slice(0, 4)
    .map((workout, index) => {
      const when = index === 0 ? 'most recent' : `${index + 1} sessions ago`;
      const completed = workout.completedSlugs
        .map((slug) => library.get(slug)?.name ?? slug)
        .join(', ');
      const declined = workout.poolSlugs
        .filter((slug) => !workout.completedSlugs.includes(slug))
        .map((slug) => library.get(slug)?.name ?? slug)
        .join(', ');

      const lines = [`- ${when} (${workout.status.toLowerCase()}):`];
      lines.push(`    completed: ${completed || 'nothing'}`);
      if (declined) lines.push(`    offered but not done: ${declined}`);
      return lines.join('\n');
    })
    .join('\n');
}

function formatActivities(input: WorkoutGenerationInput): string {
  if (input.recentActivities.length === 0) return 'No cardio logged in the last few days.';

  return input.recentActivities
    .slice(0, 6)
    .map((activity) => {
      const days = Math.max(
        0,
        Math.floor((input.now.getTime() - activity.occurredAt.getTime()) / 86_400_000),
      );
      const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
      const distance = activity.distance
        ? `, ${activity.distance.value}${activity.distance.unit}`
        : '';
      return `- ${activity.intensity} ${activity.type} ${when}: ${activity.durationMinutes} min${distance}`;
    })
    .join('\n');
}

export interface WorkoutPromptContext {
  readonly input: WorkoutGenerationInput;
  /** The deterministic engine's own analysis, shared with the model as guidance. */
  readonly selection: SelectionResult;
}

export function buildWorkoutPrompt({ input, selection }: WorkoutPromptContext): string {
  const { profile, shape } = input;

  const focusList =
    selection.focusGroups.length > 0
      ? selection.focusGroups.map((group) => MUSCLE_GROUP_LABELS[group]).join(', ')
      : 'no particular bias - balance the whole body';

  const coreGuidance = [
    `Include ${shape.coreSlots} core option${shape.coreSlots === 1 ? '' : 's'}.`,
    `Prefer these core functions, in this order of staleness: ${Object.entries(
      CORE_CATEGORY_LABELS,
    )
      .map(([key]) => key)
      .join(', ')}.`,
  ].join(' ');

  const cardioGuidance = selection.cardioLoad.explanation
    ? `Recent cardio load is ${selection.cardioLoad.score}. ${selection.cardioLoad.explanation} Reduce lower-body volume, do not remove it.`
    : 'No recent cardio adjustment needed.';

  const runnerGuidance = selection.runnerFocus
    ? `This user runs. Include ${shape.runnerSlots} exercise(s) flagged runner=key.`
    : 'This user does not currently run; no runner-support quota.';

  const restrictions =
    profile.restrictionNotes.length > 0
      ? profile.restrictionNotes.map((note) => `- ${note}`).join('\n')
      : '- none stated';

  return `## Session to build

- Date: ${input.scheduledFor.toISOString()}
- Session length: ${profile.sessionMinutes} minutes
- Preferred style: ${profile.workoutStyle}
- Goals: ${profile.goals.join(', ') || 'general fitness'}
- Pool size: exactly ${shape.poolSize} exercises
- Working sets guidance: ${shape.workingSets} sets for main movements, fewer for core and carries
- Expect the user to complete ${shape.targetCompleted.min}-${shape.targetCompleted.max} of them
- ${coreGuidance}
- ${runnerGuidance}
- ${cardioGuidance}

## Emphasise

${focusList}

## Muscle coverage over the last 14 days

${formatCoverage(input)}

## Recent strength sessions

${formatHistory(input)}

## Recent cardio

${formatActivities(input)}

## User-stated restrictions and preferences

${restrictions}

## Candidate exercises

These are the ONLY exercises you may use. They have already been filtered to the
user's equipment and restrictions. Use the exerciseId exactly as written.

${input.candidates.map(formatCandidate).join('\n')}

## Engine notes

${selection.notes.join(' ')}

Build the pool now.`;
}
