import type {
  CoreCategory,
  EquipmentType,
  Exercise,
  MuscleGroup,
  RunnerSupportLevel,
  WorkoutStatus,
} from '@/types/domain';
import type { WorkoutDetail } from '@/server/ports/models';

/**
 * View models for workouts.
 *
 * Pages are server components that read `WorkoutDetail` records, but the
 * interactive logger is a client component. Rather than shipping the whole
 * exercise library to the browser, the server flattens exactly the fields the
 * UI renders into these plain objects.
 */

export interface WorkoutExerciseView {
  readonly number: number;
  readonly exerciseId: string;
  readonly name: string;
  readonly sets: number;
  readonly reps: string;
  readonly primaryMuscles: readonly MuscleGroup[];
  readonly equipment: readonly EquipmentType[];
  readonly coreCategory: CoreCategory | null;
  readonly runnerSupport: RunnerSupportLevel;
  readonly instructions: string;
  readonly completed: boolean;
}

export interface WorkoutView {
  readonly id: string;
  readonly title: string;
  readonly reasoningSummary: string;
  readonly status: WorkoutStatus;
  readonly scheduledFor: string;
  readonly generatedAt: string;
  readonly source: string;
  readonly isScheduled: boolean;
  readonly targetMin: number;
  readonly targetMax: number;
  readonly focusMuscleGroups: readonly MuscleGroup[];
  readonly exercises: readonly WorkoutExerciseView[];
  readonly log: {
    readonly completedAt: string;
    readonly notes: string | null;
    readonly perceivedDifficulty: number | null;
    readonly durationMinutes: number | null;
    readonly outcome: string;
    readonly analysisSummary: string | null;
    readonly analysisSource: string | null;
  } | null;
  readonly musclesTrained: readonly MuscleGroup[];
}

/** Flattens a stored workout plus the library into something renderable. */
export function toWorkoutView(
  detail: WorkoutDetail,
  library: ReadonlyMap<string, Exercise>,
): WorkoutView {
  const exercises: WorkoutExerciseView[] = detail.exercises.map((row) => {
    const exercise = library.get(row.exerciseId);
    return {
      number: row.orderNumber,
      exerciseId: row.exerciseId,
      // A library entry can disappear if the library changes; the slug is a
      // readable last resort rather than a crash.
      name: exercise?.name ?? row.exerciseId,
      sets: row.sets,
      reps: row.reps,
      primaryMuscles: exercise?.primaryMuscles ?? [],
      equipment: exercise?.equipment ?? [],
      coreCategory: exercise?.coreCategory ?? null,
      runnerSupport: exercise?.runnerSupport ?? 'none',
      instructions: exercise?.instructions ?? '',
      completed: row.completed,
    };
  });

  const musclesTrained = [
    ...new Set(
      detail.coverage
        .slice()
        .sort((a, b) => b.coverageValue - a.coverageValue)
        .map((entry) => entry.muscleGroup),
    ),
  ];

  return {
    id: detail.session.id,
    title: detail.session.title,
    reasoningSummary: detail.session.reasoningSummary,
    status: detail.session.status,
    scheduledFor: detail.session.scheduledFor.toISOString(),
    generatedAt: detail.session.generatedAt.toISOString(),
    source: detail.session.source,
    isScheduled: detail.session.scheduleId !== null,
    targetMin: detail.session.targetMin,
    targetMax: detail.session.targetMax,
    focusMuscleGroups: detail.session.focusMuscleGroups,
    exercises,
    log: detail.log
      ? {
          completedAt: detail.log.completedAt.toISOString(),
          notes: detail.log.notes,
          perceivedDifficulty: detail.log.perceivedDifficulty,
          durationMinutes: detail.log.durationMinutes,
          outcome: detail.log.outcome,
          analysisSummary: detail.log.analysisSummary,
          analysisSource: detail.log.analysisSource,
        }
      : null,
    musclesTrained,
  };
}

export function completedNumbersOf(view: WorkoutView): number[] {
  return view.exercises.filter((exercise) => exercise.completed).map((exercise) => exercise.number);
}
