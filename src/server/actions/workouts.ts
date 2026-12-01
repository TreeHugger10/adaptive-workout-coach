'use server';

import { revalidatePath } from 'next/cache';
import type { ActionResult } from '@/lib/errors';
import {
  generateWorkoutSchema,
  logWorkoutSchema,
  toggleExerciseSchema,
} from '@/lib/validation/forms';
import type { MuscleGroup } from '@/types/domain';
import {
  generateWorkoutForUser,
  logWorkout,
  toggleExerciseCompletion,
} from '../services/workouts';
import { parseInput, runAuthed } from './shared';

/**
 * Workout actions.
 *
 * The pages these serve all revalidate the same set of routes, because logging
 * a workout changes the dashboard, the history list and the muscle-balance
 * figures at once.
 */

function revalidateWorkoutViews(workoutId?: string): void {
  revalidatePath('/dashboard');
  revalidatePath('/history');
  revalidatePath('/muscle-balance');
  revalidatePath('/notifications');
  if (workoutId) revalidatePath(`/workout/${workoutId}`);
}

export interface GenerateResult {
  readonly workoutId: string;
  readonly title: string;
  readonly poolSize: number;
  readonly warnings: readonly string[];
}

export async function generateWorkoutAction(
  input: unknown = {},
): Promise<ActionResult<GenerateResult>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(generateWorkoutSchema, input);
    const now = new Date();
    const scheduledFor = parsed.scheduledFor ? new Date(parsed.scheduledFor) : now;

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor,
      now,
      scheduleId: null,
      regenerate: parsed.regenerate,
    });

    revalidateWorkoutViews(detail.session.id);

    return {
      workoutId: detail.session.id,
      title: detail.session.title,
      poolSize: detail.exercises.length,
      warnings: [],
    };
  });
}

export interface LogResult {
  readonly workoutId: string;
  readonly status: string;
  readonly musclesTrained: readonly MuscleGroup[];
  readonly analysisSummary: string;
  readonly unknownNumbers: readonly number[];
  readonly followUpCancelled: boolean;
}

export async function logWorkoutAction(input: unknown): Promise<ActionResult<LogResult>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(logWorkoutSchema, input);

    const result = await logWorkout(repositories, user.id, {
      workoutId: parsed.workoutId,
      outcome: parsed.outcome,
      completedNumbers: parsed.completedNumbers,
      notes: parsed.notes ?? null,
      perceivedDifficulty: parsed.perceivedDifficulty,
      durationMinutes: parsed.durationMinutes,
    });

    revalidateWorkoutViews(parsed.workoutId);

    return {
      workoutId: parsed.workoutId,
      status: result.detail.session.status,
      musclesTrained: result.musclesTrained,
      analysisSummary: result.analysisSummary,
      unknownNumbers: result.unknownNumbers,
      followUpCancelled: result.followUpCancelled,
    };
  });
}

export async function toggleExerciseAction(
  input: unknown,
): Promise<ActionResult<{ completedNumbers: number[] }>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(toggleExerciseSchema, input);

    const detail = await toggleExerciseCompletion(
      repositories,
      user.id,
      parsed.workoutId,
      parsed.orderNumber,
      parsed.completed,
    );

    revalidatePath(`/workout/${parsed.workoutId}`);
    revalidatePath('/dashboard');

    return {
      completedNumbers: detail.exercises
        .filter((exercise) => exercise.completed)
        .map((exercise) => exercise.orderNumber),
    };
  });
}
