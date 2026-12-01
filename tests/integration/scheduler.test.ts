import { describe, expect, it } from 'vitest';
import { FOLLOW_UP_DELAY_HOURS } from '@/lib/scheduling/followup';
import { toZonedParts } from '@/lib/time/zoned';
import { runSchedulerTick } from '@/server/services/scheduler';
import { deliverDueNotifications } from '@/server/services/notifications';
import { generateWorkoutForUser, logWorkout } from '@/server/services/workouts';
import { loadDashboard } from '@/server/services/dashboard';
import { BASE_NOW, onboardedUser, TZ } from '../helpers/app';

const HOUR = 3_600_000;

describe('runSchedulerTick', () => {
  it('creates a workout for each upcoming schedule slot', async () => {
    const { repositories, user } = await onboardedUser({ workoutDays: [1, 4] });

    const result = await runSchedulerTick(repositories, BASE_NOW);

    expect(result.errors).toEqual([]);
    expect(result.workoutsCreated).toBeGreaterThan(0);

    const sessions = await repositories.workouts.list(user.id);
    expect(sessions.length).toBe(result.workoutsCreated);

    for (const session of sessions) {
      expect(session.session.scheduleId).not.toBeNull();
      expect(session.exercises.length).toBeGreaterThan(0);
      // Every generated slot lands on one of the scheduled weekdays.
      expect([1, 4]).toContain(toZonedParts(session.session.scheduledFor, TZ).weekday);
    }
  });

  it('is idempotent: a second tick creates nothing new', async () => {
    const { repositories, user } = await onboardedUser();

    const first = await runSchedulerTick(repositories, BASE_NOW);
    const second = await runSchedulerTick(repositories, BASE_NOW);

    expect(second.workoutsCreated).toBe(0);
    expect(second.workoutsSkipped).toBe(first.slotsConsidered);

    const sessions = await repositories.workouts.list(user.id);
    expect(sessions).toHaveLength(first.workoutsCreated);
  });

  it('ignores disabled schedule rows', async () => {
    const { repositories, user } = await onboardedUser({ workoutDays: [1, 4] });

    const schedules = await repositories.schedules.list(user.id);
    for (const schedule of schedules) {
      await repositories.schedules.update(schedule.id, { enabled: false });
    }

    const result = await runSchedulerTick(repositories, BASE_NOW);

    expect(result.slotsConsidered).toBe(0);
    expect(result.workoutsCreated).toBe(0);
  });

  it('delivers the reminder once its time arrives', async () => {
    const { repositories, user } = await onboardedUser();

    const scheduledFor = new Date(BASE_NOW.getTime() + 2 * HOUR);
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor,
      now: BASE_NOW,
    });

    // Too early.
    await deliverDueNotifications(repositories, BASE_NOW);
    let reminder = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_REMINDER',
    );
    expect(reminder?.sentAt).toBeNull();

    // Due.
    const report = await deliverDueNotifications(repositories, new Date(scheduledFor.getTime()));
    expect(report.sent).toBeGreaterThanOrEqual(1);

    reminder = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_REMINDER',
    );
    expect(reminder?.sentAt).not.toBeNull();
  });
});

describe('the 24-hour follow-up', () => {
  it('is not sent before 24 hours have passed', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    await deliverDueNotifications(repositories, new Date(BASE_NOW.getTime() + 23 * HOUR));

    const followUp = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_FOLLOW_UP',
    );
    expect(followUp?.sentAt).toBeNull();
    expect(followUp?.cancelledAt).toBeNull();
  });

  it('is sent when the workout is still unlogged after 24 hours', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const after = new Date(BASE_NOW.getTime() + (FOLLOW_UP_DELAY_HOURS + 1) * HOUR);
    const report = await deliverDueNotifications(repositories, after);

    expect(report.sent).toBeGreaterThanOrEqual(1);

    const followUp = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_FOLLOW_UP',
    );
    expect(followUp?.sentAt).not.toBeNull();
    expect(followUp?.cancelledAt).toBeNull();
    expect(followUp?.message).toMatch(/not logged yet/i);
    expect(followUp?.title).toMatch(/how did your workout go/i);
  });

  it('is suppressed when the workout is logged first', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'completed',
      completedNumbers: [1, 2, 3, 4, 5],
      now: new Date(BASE_NOW.getTime() + 2 * HOUR),
    });

    const after = new Date(BASE_NOW.getTime() + (FOLLOW_UP_DELAY_HOURS + 1) * HOUR);
    await deliverDueNotifications(repositories, after);

    const followUp = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_FOLLOW_UP',
    );
    expect(followUp?.sentAt).toBeNull();
    expect(followUp?.cancelledAt).not.toBeNull();
  });

  it('is suppressed even when logging happens after the due time but before the tick', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    // The follow-up is already due, but the user logs before the tick runs.
    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'skipped',
      completedNumbers: [],
      now: new Date(BASE_NOW.getTime() + 25 * HOUR),
    });

    const report = await deliverDueNotifications(
      repositories,
      new Date(BASE_NOW.getTime() + 26 * HOUR),
    );

    const followUp = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_FOLLOW_UP',
    );
    expect(followUp?.sentAt).toBeNull();
    expect(followUp?.cancelledAt).not.toBeNull();
    expect(report.cancelled).toBeGreaterThanOrEqual(1);
  });

  it('can be answered from the follow-up, which logs the workout', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: BASE_NOW,
      now: BASE_NOW,
    });

    const dueAt = new Date(BASE_NOW.getTime() + 25 * HOUR);
    await deliverDueNotifications(repositories, dueAt);

    const dashboard = await loadDashboard(repositories, user.id, dueAt);
    expect(dashboard.pendingFollowUp?.workoutSessionId).toBe(detail.session.id);

    // The user answers "I completed part of it" with the numbers they managed.
    const result = await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'partial',
      completedNumbers: [2, 5, 7],
      now: dueAt,
    });

    expect(result.detail.session.status).toBe('PARTIAL');

    const afterAnswer = await loadDashboard(repositories, user.id, dueAt);
    expect(afterAnswer.pendingFollowUp).toBeNull();
  });

  it('cancels the reminder for a workout that is already resolved', async () => {
    const { repositories, user } = await onboardedUser();

    const scheduledFor = new Date(BASE_NOW.getTime() + 4 * HOUR);
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor,
      now: BASE_NOW,
    });

    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'completed',
      completedNumbers: [1, 2, 3, 4, 5],
      now: BASE_NOW,
    });

    await deliverDueNotifications(repositories, new Date(scheduledFor.getTime() + HOUR));

    const reminder = await repositories.notifications.findForSession(
      detail.session.id,
      'WORKOUT_REMINDER',
    );
    expect(reminder?.sentAt).toBeNull();
    expect(reminder?.cancelledAt).not.toBeNull();
  });
});

describe('dashboard status', () => {
  it('reports a rest day when nothing is scheduled', async () => {
    const { repositories, user } = await onboardedUser({ workoutDays: [] });

    const dashboard = await loadDashboard(repositories, user.id, BASE_NOW);
    expect(dashboard.todayStatus).toBe('rest_day');
    expect(dashboard.todayWorkout).toBeNull();
  });

  it('reports a workout waiting to be logged', async () => {
    const { repositories, user } = await onboardedUser();

    await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: new Date(BASE_NOW.getTime() - 2 * HOUR),
      now: BASE_NOW,
    });

    const dashboard = await loadDashboard(repositories, user.id, BASE_NOW);
    expect(dashboard.todayStatus).toBe('workout_waiting_to_be_logged');
  });

  it('reports a completed workout and counts the streak', async () => {
    const { repositories, user } = await onboardedUser();

    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: new Date(BASE_NOW.getTime() - 2 * HOUR),
      now: BASE_NOW,
    });
    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: 'completed',
      completedNumbers: [1, 2, 3, 4, 5, 6],
      now: BASE_NOW,
    });

    const dashboard = await loadDashboard(repositories, user.id, BASE_NOW);
    expect(dashboard.todayStatus).toBe('workout_completed');
    expect(dashboard.consistency.streak).toBe(1);
    expect(dashboard.consistency.completedInWindow).toBe(1);
  });

  it('breaks the streak on a skipped session but not on a partial one', async () => {
    const { repositories, user } = await onboardedUser();

    const makeAndLog = async (daysAgo: number, outcome: 'completed' | 'partial' | 'skipped') => {
      const when = new Date(BASE_NOW.getTime() - daysAgo * 24 * HOUR);
      const detail = await generateWorkoutForUser(repositories, user.id, {
        scheduledFor: when,
        now: when,
      });
      await logWorkout(repositories, user.id, {
        workoutId: detail.session.id,
        outcome,
        completedNumbers:
          outcome === 'skipped' ? [] : outcome === 'partial' ? [1, 2] : [1, 2, 3, 4, 5],
        now: when,
      });
    };

    await makeAndLog(6, 'completed');
    await makeAndLog(4, 'skipped');
    await makeAndLog(2, 'partial');
    await makeAndLog(1, 'completed');

    const dashboard = await loadDashboard(repositories, user.id, BASE_NOW);
    // Newest first: completed, partial, then the skipped one stops the count.
    expect(dashboard.consistency.streak).toBe(2);
    expect(dashboard.consistency.skippedInWindow).toBe(1);
  });

  it('surfaces the muscle-balance snapshot', async () => {
    const { repositories, user } = await onboardedUser();

    const dashboard = await loadDashboard(repositories, user.id, BASE_NOW);

    expect(dashboard.coverage).toHaveLength(15);
    expect(dashboard.neglected).toHaveLength(4);
    expect(dashboard.coverageLevels.not_recent).toBe(15);
  });
});
