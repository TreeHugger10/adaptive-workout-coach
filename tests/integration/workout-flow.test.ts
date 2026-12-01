import { describe, expect, it } from 'vitest';
import { requireExercise } from '@/data/exercises';
import { toCoverageMap } from '@/lib/workout-engine/coverage';
import { loadMuscleCoverage } from '@/server/services/context';
import {
  generateWorkoutForUser,
  getWorkoutForUser,
  logWorkout,
  toggleExerciseCompletion,
} from '@/server/services/workouts';
import { BASE_NOW, daysFromBase, onboardedUser } from '../helpers/app';

describe('workout generation', () => {
  it('stores a session with its numbered exercise pool', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    expect(detail.session.status).toBe('PLANNED');
    expect(detail.session.source).toBe('deterministic');
    expect(detail.session.title.length).toBeGreaterThan(0);
    expect(detail.exercises).toHaveLength(10);
    expect(detail.exercises.map((exercise) => exercise.orderNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(detail.exercises.every((exercise) => !exercise.completed)).toBe(true);
    expect(detail.session.targetMin).toBe(5);
    expect(detail.session.targetMax).toBe(7);
  });

  it('only offers exercises the user has equipment for', async () => {
    const { repositories, user } = await onboardedUser({ equipment: ['bodyweight'] });

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    for (const exercise of detail.exercises) {
      expect(requireExercise(exercise.exerciseId).equipment).toEqual(['bodyweight']);
    }
  });

  it('does not generate twice for the same schedule slot', async () => {
    const { repositories, user } = await onboardedUser();
    const schedules = await repositories.schedules.list(user.id);
    const scheduleId = schedules[0]!.id;

    const first = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
      scheduleId,
    });
    const second = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
      scheduleId,
    });

    expect(second.session.id).toBe(first.session.id);

    const all = await repositories.workouts.list(user.id);
    expect(all).toHaveLength(1);
  });

  it('queues a reminder and a 24-hour follow-up', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const reminder = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_REMINDER',
    );
    const followUp = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_FOLLOW_UP',
    );

    expect(reminder?.scheduledFor.getTime()).toBe(BASE_NOW.getTime());
    expect(followUp?.scheduledFor.getTime()).toBe(BASE_NOW.getTime() + 24 * 3_600_000);
    expect(followUp?.sentAt).toBeNull();
    expect(followUp?.cancelledAt).toBeNull();
  });

  it('refuses to regenerate a workout that has been logged', async () => {
    const { repositories, user } = await onboardedUser();
    const schedules = await repositories.schedules.list(user.id);
    const scheduleId = schedules[0]!.id;

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
      scheduleId,
    });

    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'completed',
      completedNumbers: [1, 2, 3, 4, 5],
      now: BASE_NOW,
    });

    await expect(
      generateWorkoutForUser(repositories, user.id, {
        scheduledFor: BASE_NOW,
        now: BASE_NOW,
        scheduleId,
        regenerate: true,
      }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

describe('exercise completion', () => {
  it('records a single exercise without finalising the workout', async () => {
    const { repositories, user } = await onboardedUser();
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const updated = await toggleExerciseCompletion(
      repositories,
      user.id,
      detail.session.id,
      3,
      true,
      BASE_NOW,
    );

    expect(updated.exercises.find((e) => e.orderNumber === 3)?.completed).toBe(true);
    expect(updated.exercises.find((e) => e.orderNumber === 3)?.completedAt).not.toBeNull();
    // Still planned: ticking a box is not the same as logging the session.
    expect(updated.session.status).toBe('PLANNED');
    expect(updated.log).toBeNull();
  });

  it('un-ticks an exercise', async () => {
    const { repositories, user } = await onboardedUser();
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    await toggleExerciseCompletion(repositories, user.id, detail.session.id, 2, true, BASE_NOW);
    const updated = await toggleExerciseCompletion(
      repositories,
      user.id,
      detail.session.id,
      2,
      false,
      BASE_NOW,
    );

    expect(updated.exercises.find((e) => e.orderNumber === 2)?.completed).toBe(false);
    expect(updated.exercises.find((e) => e.orderNumber === 2)?.completedAt).toBeNull();
  });

  it('refuses to touch another user\'s workout', async () => {
    const { repositories, user } = await onboardedUser();
    const other = await repositories.users.create({ email: 'intruder@example.com' });

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    await expect(
      getWorkoutForUser(repositories, other.id, detail.session.id),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('logging a workout', () => {
  it('translates exercise numbers into completion, coverage and status', async () => {
    const { repositories, user } = await onboardedUser();
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const chosen = [1, 3, 4, 5, 8, 10];
    const result = await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'completed',
      completedNumbers: chosen,
      notes: 'Felt good.',
      perceivedDifficulty: 6,
      durationMinutes: 44,
      now: new Date(BASE_NOW.getTime() + 3_600_000),
    });

    expect(result.detail.session.status).toBe('COMPLETED');
    expect(result.unknownNumbers).toEqual([]);

    const completed = result.detail.exercises.filter((exercise) => exercise.completed);
    expect(completed.map((exercise) => exercise.orderNumber)).toEqual(chosen);

    expect(result.detail.log?.notes).toBe('Felt good.');
    expect(result.detail.log?.perceivedDifficulty).toBe(6);
    expect(result.detail.log?.outcome).toBe('completed');
    expect(result.detail.log?.analysisSummary?.length).toBeGreaterThan(0);

    expect(result.musclesTrained.length).toBeGreaterThan(3);
    expect(result.detail.coverage.length).toBeGreaterThan(3);
    for (const entry of result.detail.coverage) {
      expect(entry.coverageValue).toBeGreaterThan(0);
    }
  });

  it('marks a workout partial when the user falls short of the target', async () => {
    const { repositories, user } = await onboardedUser();
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const result = await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'partial',
      completedNumbers: [1, 2],
      now: BASE_NOW,
    });

    expect(result.detail.session.status).toBe('PARTIAL');
  });

  it('records a skipped workout without judgement and with no coverage', async () => {
    const { repositories, user } = await onboardedUser();
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const result = await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'skipped',
      completedNumbers: [],
      now: BASE_NOW,
    });

    expect(result.detail.session.status).toBe('SKIPPED');
    expect(result.detail.coverage).toEqual([]);
    expect(result.detail.exercises.every((exercise) => !exercise.completed)).toBe(true);
    expect(result.analysisSummary).toMatch(/skipped/i);
    expect(result.analysisSummary).not.toMatch(/fail|lazy|should have/i);
  });

  it('reports exercise numbers that were not in the pool', async () => {
    const { repositories, user } = await onboardedUser();
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const result = await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'completed',
      completedNumbers: [1, 2, 3, 4, 5, 99],
      now: BASE_NOW,
    });

    expect(result.unknownNumbers).toEqual([99]);
    expect(result.detail.session.status).toBe('COMPLETED');
  });

  it('cancels the 24-hour follow-up', async () => {
    const { repositories, user } = await onboardedUser();
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const result = await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'completed',
      completedNumbers: [1, 2, 3, 4, 5],
      now: new Date(BASE_NOW.getTime() + 3_600_000),
    });

    expect(result.followUpCancelled).toBe(true);

    const followUp = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_FOLLOW_UP',
    );
    expect(followUp?.cancelledAt).not.toBeNull();
    expect(followUp?.sentAt).toBeNull();
  });

  it('is re-runnable, so a follow-up answer can correct an earlier log', async () => {
    const { repositories, user } = await onboardedUser();
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'partial',
      completedNumbers: [1, 2],
      now: BASE_NOW,
    });

    const corrected = await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'completed',
      completedNumbers: [1, 2, 3, 4, 5, 6],
      now: BASE_NOW,
    });

    expect(corrected.detail.session.status).toBe('COMPLETED');
    expect(corrected.detail.exercises.filter((e) => e.completed)).toHaveLength(6);

    const logs = await repositories.workouts.findById(detail.session.id);
    expect(logs?.log?.outcome).toBe('completed');
  });
});

describe('muscle coverage updates', () => {
  it('rises for the muscles that were actually trained', async () => {
    const { repositories, user } = await onboardedUser();

    const before = toCoverageMap(await loadMuscleCoverage(repositories, user.id, BASE_NOW));
    expect(before.chest.level).toBe('not_recent');

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    // Assert against the pool that was actually generated. Hard-coding a muscle
    // would make the test depend on the engine's tie-breaking, which is seeded
    // per user and so varies between runs.
    const target = detail.exercises[0]!;
    const trained = requireExercise(target.exerciseId).primaryMuscles;
    expect(trained.length).toBeGreaterThan(0);

    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'partial',
      completedNumbers: [target.orderNumber],
      now: BASE_NOW,
    });

    const after = toCoverageMap(await loadMuscleCoverage(repositories, user.id, BASE_NOW));
    for (const muscle of trained) {
      expect(after[muscle].score).toBeGreaterThan(0);
      expect(after[muscle].level).not.toBe('not_recent');
      expect(after[muscle].daysSinceLastTrained).toBe(0);
    }
  });

  it('does not credit exercises the user skipped', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const first = detail.exercises[0]!;
    const skipped = detail.exercises.slice(1);

    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'partial',
      completedNumbers: [first.orderNumber],
      now: BASE_NOW,
    });

    const coverage = toCoverageMap(await loadMuscleCoverage(repositories, user.id, BASE_NOW));
    const creditedMuscles = requireExercise(first.exerciseId).primaryMuscles;

    for (const muscle of creditedMuscles) {
      expect(coverage[muscle].score).toBeGreaterThan(0);
    }

    // A muscle that only the skipped options trained stays untouched.
    const skippedOnly = skipped
      .flatMap((exercise) => requireExercise(exercise.exerciseId).primaryMuscles)
      .find(
        (muscle) =>
          !creditedMuscles.includes(muscle) &&
          !requireExercise(first.exerciseId).secondaryMuscles.includes(muscle),
      );

    if (skippedOnly) {
      expect(coverage[skippedOnly].score).toBe(0);
    }
  });
});

describe('adaptation across sessions', () => {
  it('biases the next session away from what was just trained', async () => {
    const { repositories, user } = await onboardedUser();

    const first = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const completedNumbers = [1, 2, 3, 4, 5, 6];
    await logWorkout(repositories, user.id, {
      workoutId: first.session.id,
      outcome: 'completed',
      completedNumbers,
      now: BASE_NOW,
    });

    const completedSlugs = first.exercises
      .filter((exercise) => completedNumbers.includes(exercise.orderNumber))
      .map((exercise) => exercise.exerciseId);

    const twoDaysLater = daysFromBase(2);
    const second = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: twoDaysLater,
      now: twoDaysLater,
    });

    const secondSlugs = second.exercises.map((exercise) => exercise.exerciseId);
    const repeats = secondSlugs.filter((slug) => completedSlugs.includes(slug));

    // Rotation should keep most of the just-completed movements out.
    expect(repeats.length).toBeLessThan(completedSlugs.length / 2);
    expect(second.session.reasoningSummary).toMatch(/last session/i);
  });

  it('still includes core work every session', async () => {
    const { repositories, user } = await onboardedUser();

    for (let index = 0; index < 4; index += 1) {
      const when = daysFromBase(index * 2);
      const detail = await generateWorkoutForUser(repositories, user.id, {
        scheduledFor: when,
        now: when,
      });

      const coreCount = detail.exercises.filter((exercise) => {
        const library = requireExercise(exercise.exerciseId);
        return library.coreCategory !== null || library.category === 'core';
      }).length;

      expect(coreCount).toBeGreaterThanOrEqual(2);

      await logWorkout(repositories, user.id, {
        workoutId: detail.session.id,
        outcome: 'completed',
        completedNumbers: [1, 2, 3, 4, 5, 6],
        now: when,
      });
    }
  });

  it('includes runner-support work for a runner across sessions', async () => {
    const { repositories, user } = await onboardedUser({
      runs: true,
      goals: ['running_support', 'race_10k'],
      cardio: {
        runDays: [2, 4],
        weeklyDistance: 15,
        distanceUnit: 'mi',
        trainingGoal: '10K',
        recentRaces: null,
        cardioTypes: ['run'],
      },
    });

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const keyCount = detail.exercises.filter(
      (exercise) => requireExercise(exercise.exerciseId).runnerSupport === 'key',
    ).length;

    expect(keyCount).toBeGreaterThanOrEqual(2);
  });

  it('reduces lower-body volume after a hard run', async () => {
    const { repositories, user } = await onboardedUser({ runs: true });

    await repositories.activities.create({
      userId: user.id,
      activityType: 'run',
      occurredAt: new Date(BASE_NOW.getTime() - 10 * 3_600_000),
      durationMinutes: 85,
      distanceValue: 9,
      distanceUnit: 'mi',
      intensity: 'hard',
      notes: null,
    });

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const lowerBody = detail.exercises.filter((exercise) =>
      (['squat', 'hinge', 'lunge'] as string[]).includes(
        requireExercise(exercise.exerciseId).category,
      ),
    );

    expect(lowerBody.length).toBeGreaterThan(0);
    for (const exercise of lowerBody) {
      expect(exercise.sets).toBeLessThanOrEqual(2);
    }
    expect(detail.session.reasoningSummary).toMatch(/cardio/i);
  });
});
