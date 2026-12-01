import { isAppError } from '@/lib/errors';
import { generationWindow, slotsInWindow } from '@/lib/scheduling/slots';
import type { Repositories } from '../ports/repository';
import { deliverDueNotifications, type DeliveryReport } from './notifications';
import { generateWorkoutForUser } from './workouts';

/**
 * The scheduler tick.
 *
 * One deterministic, idempotent function that can be driven by anything: a
 * cron job hitting `/api/cron/tick`, a long-running worker (`npm run worker`),
 * a queue consumer, or a test calling it directly with a fixed `now`.
 *
 * It does exactly two things, in order:
 *
 *   1. make sure a workout exists for every schedule slot inside the window
 *   2. deliver every notification that is due, re-checking follow-ups first
 *
 * Running it twice in a row produces no duplicates, which is the property that
 * makes it safe to run on a one-minute cron and also safe to retry.
 */

export interface TickResult {
  readonly now: string;
  readonly slotsConsidered: number;
  readonly workoutsCreated: number;
  readonly workoutsSkipped: number;
  readonly notifications: DeliveryReport;
  readonly errors: readonly string[];
}

export async function runSchedulerTick(
  repositories: Repositories,
  now = new Date(),
): Promise<TickResult> {
  const errors: string[] = [];

  const schedules = await repositories.schedules.listEnabledForAllUsers();
  const userIds = [...new Set(schedules.map((schedule) => schedule.userId))];

  const users = await Promise.all(userIds.map((id) => repositories.users.findById(id)));
  const timezones = new Map(
    users.flatMap((user) => (user ? [[user.id, user.timezone] as const] : [])),
  );

  const { from, until } = generationWindow(now);
  const slots = slotsInWindow(schedules, (userId) => timezones.get(userId), from, until);

  let workoutsCreated = 0;
  let workoutsSkipped = 0;

  for (const slot of slots) {
    try {
      const existing = await repositories.workouts.findByScheduleSlot(
        slot.userId,
        slot.scheduleId,
        slot.scheduledFor,
      );

      if (existing) {
        workoutsSkipped += 1;
        continue;
      }

      await generateWorkoutForUser(repositories, slot.userId, {
        scheduledFor: slot.scheduledFor,
        now,
        scheduleId: slot.scheduleId,
      });
      workoutsCreated += 1;
    } catch (error) {
      // A conflict means a concurrent tick created it; that is not a failure.
      if (isAppError(error) && error.code === 'CONFLICT') {
        workoutsSkipped += 1;
        continue;
      }
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`slot ${slot.scheduleId}@${slot.scheduledFor.toISOString()}: ${message}`);
      console.error('[scheduler] slot failed', message);
    }
  }

  let notifications: DeliveryReport = { sent: 0, cancelled: 0, skipped: 0 };
  try {
    notifications = await deliverDueNotifications(repositories, now);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    errors.push(`notification delivery: ${message}`);
    console.error('[scheduler] notification delivery failed', message);
  }

  return {
    now: now.toISOString(),
    slotsConsidered: slots.length,
    workoutsCreated,
    workoutsSkipped,
    notifications,
    errors,
  };
}
