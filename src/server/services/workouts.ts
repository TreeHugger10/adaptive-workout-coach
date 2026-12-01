import { generateWorkout as generateWithCoach, analyzeWorkoutLog } from '@/lib/ai';
import { conflict, forbidden, notFound } from '@/lib/errors';
import {
  musclesTrained,
  resolveCompletedNumbers,
  statusFromOutcome,
  type LogOutcome,
  type PoolItem,
} from '@/lib/workout-engine/logging';
import {
  PRIMARY_POINTS,
  SECONDARY_POINTS,
  volumeWeight,
} from '@/lib/workout-engine/coverage';
import { roundTo } from '@/lib/utils';
import type { Exercise, MuscleGroup } from '@/types/domain';
import type { MuscleCoverageRecord, WorkoutDetail } from '../ports/models';
import type { Repositories } from '../ports/repository';
import { buildGenerationInput } from './context';
import { cancelFollowUp, queueWorkoutNotifications } from './notifications';

/**
 * Workout generation and logging.
 *
 * The two operations that define the product:
 *
 *  - `generateWorkoutForUser` builds a session, stores it, and queues its
 *    reminder and 24-hour follow-up.
 *  - `logWorkout` turns the exercise numbers the user ticked into completion
 *    state, muscle coverage and a status, and suppresses the follow-up.
 */

export interface GenerateOptions {
  readonly scheduledFor: Date;
  readonly now?: Date;
  readonly scheduleId?: string | null;
  /** When false, an existing session for this slot is returned as-is. */
  readonly regenerate?: boolean;
  /** Skips notification queueing, used when seeding historical demo data. */
  readonly queueNotifications?: boolean;
}

export async function generateWorkoutForUser(
  repositories: Repositories,
  userId: string,
  options: GenerateOptions,
): Promise<WorkoutDetail> {
  const now = options.now ?? new Date();
  const scheduleId = options.scheduleId ?? null;

  // Duplicate-generation guard. Two scheduler ticks, or a tick racing a manual
  // "generate now", must not produce two workouts for the same slot.
  const existing = await repositories.workouts.findByScheduleSlot(
    userId,
    scheduleId,
    options.scheduledFor,
  );
  if (existing && !options.regenerate) return existing;
  if (existing?.log) {
    throw conflict('That workout has already been logged, so it cannot be regenerated.');
  }

  const { input, context } = await buildGenerationInput(
    repositories,
    userId,
    options.scheduledFor,
    now,
  );

  const generated = await generateWithCoach(input, {
    preferredProvider: context.user.aiProvider,
  });

  const detail = await repositories.workouts.create({
    session: {
      userId,
      scheduledFor: options.scheduledFor,
      generatedAt: now,
      status: 'PLANNED',
      title: generated.title,
      reasoningSummary: generated.reasoningSummary,
      focusMuscleGroups: generated.focusMuscleGroups,
      targetMin: generated.targetCompleted.min,
      targetMax: generated.targetCompleted.max,
      source: generated.source,
      sessionMinutes: context.engineProfile.sessionMinutes,
      scheduleId,
    },
    exercises: generated.exercises.map((exercise) => ({
      exerciseId: exercise.exerciseId,
      orderNumber: exercise.number,
      sets: exercise.sets,
      reps: exercise.reps,
    })),
  });

  if (options.queueNotifications !== false) {
    await queueWorkoutNotifications(repositories, context.user, detail);
  }

  return detail;
}

/** Loads a workout, enforcing ownership. */
export async function getWorkoutForUser(
  repositories: Repositories,
  userId: string,
  workoutId: string,
): Promise<WorkoutDetail> {
  const detail = await repositories.workouts.findById(workoutId);
  if (!detail) throw notFound(`Workout not found: ${workoutId}`);
  if (detail.session.userId !== userId) throw forbidden('That workout belongs to someone else.');
  return detail;
}

/**
 * Coverage points this one session contributed, before recency decay.
 *
 * Stored per session so the history page can show what a given workout
 * covered, independently of how long ago it was.
 */
export function sessionCoverage(
  workoutSessionId: string,
  completed: readonly { readonly exercise: Exercise; readonly sets: number }[],
): MuscleCoverageRecord[] {
  const totals = new Map<MuscleGroup, number>();

  for (const item of completed) {
    const weight = volumeWeight(item.sets);
    for (const muscle of item.exercise.primaryMuscles) {
      totals.set(muscle, (totals.get(muscle) ?? 0) + PRIMARY_POINTS * weight);
    }
    for (const muscle of item.exercise.secondaryMuscles) {
      totals.set(muscle, (totals.get(muscle) ?? 0) + SECONDARY_POINTS * weight);
    }
  }

  return [...totals.entries()]
    .map(([muscleGroup, value]) => ({
      workoutSessionId,
      muscleGroup,
      coverageValue: roundTo(value, 3),
    }))
    .sort((a, b) => a.muscleGroup.localeCompare(b.muscleGroup));
}

export interface LogWorkoutInput {
  readonly workoutId: string;
  readonly outcome: LogOutcome;
  readonly completedNumbers: readonly number[];
  readonly notes?: string | null;
  readonly perceivedDifficulty?: number | null;
  readonly durationMinutes?: number | null;
  readonly now?: Date;
}

export interface LogWorkoutResult {
  readonly detail: WorkoutDetail;
  readonly musclesTrained: readonly MuscleGroup[];
  readonly analysisSummary: string;
  readonly unknownNumbers: readonly number[];
  readonly followUpCancelled: boolean;
}

/**
 * Records what the user actually did.
 *
 * This is the single write path for completion, used by the dashboard quick-log,
 * the workout detail page and the 24-hour follow-up form, so all three produce
 * identical state.
 */
export async function logWorkout(
  repositories: Repositories,
  userId: string,
  input: LogWorkoutInput,
): Promise<LogWorkoutResult> {
  const now = input.now ?? new Date();
  const existing = await getWorkoutForUser(repositories, userId, input.workoutId);

  const pool: PoolItem[] = existing.exercises.map((exercise) => ({
    number: exercise.orderNumber,
    exerciseId: exercise.exerciseId,
    sets: exercise.sets,
    reps: exercise.reps,
  }));

  const { completed, unknownNumbers } = resolveCompletedNumbers(pool, input.completedNumbers);

  const status = statusFromOutcome(
    input.outcome,
    pool.length,
    completed.length,
    existing.session.targetMin,
  );

  await repositories.workouts.setExerciseCompletion(
    existing.session.id,
    completed.map((item) => item.number),
    now,
  );
  const session = await repositories.workouts.updateStatus(existing.session.id, status);

  // Hydrate from the library so coverage is computed from authoritative data
  // rather than whatever was stored on the workout row.
  const libraryExercises = await repositories.exercises.listBySlugs(
    completed.map((item) => item.exerciseId),
  );
  const libraryMap = new Map(libraryExercises.map((exercise) => [exercise.slug, exercise]));

  const completedWithExercises = completed.flatMap((item) => {
    const exercise = libraryMap.get(item.exerciseId);
    return exercise ? [{ exercise, sets: item.sets }] : [];
  });

  const coverage = sessionCoverage(session.id, completedWithExercises);
  await repositories.workouts.replaceCoverage(session.id, coverage);

  const muscles = musclesTrained(completedWithExercises.map((item) => item.exercise));

  const user = await repositories.users.findById(userId);

  const analysis = await analyzeWorkoutLog(
    {
      workoutTitle: session.title,
      scheduledFor: session.scheduledFor,
      status,
      pool: existing.exercises.map((exercise) => ({
        number: exercise.orderNumber,
        name: libraryMap.get(exercise.exerciseId)?.name ?? exercise.exerciseId,
      })),
      completedNumbers: completed.map((item) => item.number),
      musclesTrained: muscles.all,
      notes: input.notes ?? null,
      perceivedDifficulty: input.perceivedDifficulty ?? null,
      durationMinutes: input.durationMinutes ?? null,
    },
    { preferredProvider: user?.aiProvider },
  );

  await repositories.workouts.upsertLog({
    workoutSessionId: session.id,
    completedAt: now,
    notes: input.notes ?? null,
    perceivedDifficulty: input.perceivedDifficulty ?? null,
    durationMinutes: input.durationMinutes ?? null,
    outcome: input.outcome,
    analysisSummary: analysis.summary,
    analysisSource: analysis.source,
  });

  // Logging is exactly what the follow-up was waiting for.
  const followUpCancelled = await cancelFollowUp(repositories, session.id, now);

  const detail = await repositories.workouts.findById(session.id);
  if (!detail) throw notFound(`Workout disappeared while logging: ${session.id}`);

  return {
    detail,
    musclesTrained: muscles.all,
    analysisSummary: analysis.summary,
    unknownNumbers,
    followUpCancelled,
  };
}

/**
 * Toggles one exercise without finalising the workout.
 *
 * Powers the per-exercise checkboxes: ticking boxes should feel instant and
 * must not imply the session is over.
 */
export async function toggleExerciseCompletion(
  repositories: Repositories,
  userId: string,
  workoutId: string,
  orderNumber: number,
  completed: boolean,
  now = new Date(),
): Promise<WorkoutDetail> {
  const existing = await getWorkoutForUser(repositories, userId, workoutId);

  const current = new Set(
    existing.exercises.filter((exercise) => exercise.completed).map((e) => e.orderNumber),
  );
  if (completed) current.add(orderNumber);
  else current.delete(orderNumber);

  await repositories.workouts.setExerciseCompletion(workoutId, [...current], now);

  const detail = await repositories.workouts.findById(workoutId);
  if (!detail) throw notFound(`Workout not found: ${workoutId}`);
  return detail;
}
