import { deliver } from '@/lib/notifications/channels';
import {
  FOLLOW_UP_TITLE,
  REMINDER_TITLE,
  followUpMessage,
  followUpTime,
  isResolved,
  reminderMessage,
  shouldCancelFollowUp,
} from '@/lib/scheduling/followup';
import { isAppError } from '@/lib/errors';
import type { NotificationRecord, UserRecord, WorkoutDetail } from '../ports/models';
import type { Repositories } from '../ports/repository';

/**
 * Notification lifecycle.
 *
 * Reminders and follow-ups are *rows*, created when the workout is created and
 * delivered later by the scheduler. Nothing relies on a language model
 * remembering to come back in 24 hours; the queue is in the database and the
 * tick is deterministic. See docs/scheduling.md.
 */

export interface QueuedNotifications {
  readonly reminder: NotificationRecord | null;
  readonly followUp: NotificationRecord | null;
}

/**
 * Queues the reminder and the 24-hour check-in for a workout.
 *
 * Idempotent: the unique constraint on (workoutSessionId, type) means a second
 * call is a no-op rather than a duplicate. A failure here is swallowed, because
 * a missing reminder must never lose a successfully generated workout.
 */
export async function queueWorkoutNotifications(
  repositories: Repositories,
  user: UserRecord,
  detail: WorkoutDetail,
): Promise<QueuedNotifications> {
  const { session, exercises } = detail;

  const create = async (
    type: 'WORKOUT_REMINDER' | 'WORKOUT_FOLLOW_UP',
    title: string,
    message: string,
    scheduledFor: Date,
  ): Promise<NotificationRecord | null> => {
    const existing = await repositories.notifications.findForSession(session.id, type);
    if (existing) return existing;

    try {
      return await repositories.notifications.create({
        userId: user.id,
        type,
        channel: 'IN_APP',
        title,
        message,
        scheduledFor,
        sentAt: null,
        readAt: null,
        cancelledAt: null,
        workoutSessionId: session.id,
      });
    } catch (error) {
      // CONFLICT means another tick won the race, which is a success for us.
      if (isAppError(error) && error.code === 'CONFLICT') {
        return repositories.notifications.findForSession(session.id, type);
      }
      console.error(
        `[notifications] could not queue ${type} for workout ${session.id}`,
        error instanceof Error ? error.message : error,
      );
      return null;
    }
  };

  const reminder = await create(
    'WORKOUT_REMINDER',
    REMINDER_TITLE,
    reminderMessage(session.title, exercises.length, session.targetMin),
    session.scheduledFor,
  );

  const followUp = await create(
    'WORKOUT_FOLLOW_UP',
    FOLLOW_UP_TITLE,
    followUpMessage(session.title),
    followUpTime(session.scheduledFor),
  );

  return { reminder, followUp };
}

/**
 * Suppresses the pending check-in for a workout.
 *
 * Returns whether anything was actually cancelled, which the UI uses to confirm
 * "we won't ask you about this one".
 */
export async function cancelFollowUp(
  repositories: Repositories,
  workoutSessionId: string,
  now = new Date(),
): Promise<boolean> {
  try {
    const count = await repositories.notifications.cancelForSession(
      workoutSessionId,
      'WORKOUT_FOLLOW_UP',
      now,
    );
    return count > 0;
  } catch (error) {
    console.error(
      `[notifications] could not cancel follow-up for ${workoutSessionId}`,
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

export interface DeliveryReport {
  readonly sent: number;
  readonly cancelled: number;
  readonly skipped: number;
}

/**
 * Delivers every due notification.
 *
 * Follow-ups are re-checked against the workout's current state immediately
 * before sending, which closes the race between a scheduler tick and a user
 * logging their workout in the same moment.
 */
export async function deliverDueNotifications(
  repositories: Repositories,
  now = new Date(),
  limit = 200,
): Promise<DeliveryReport> {
  const due = await repositories.notifications.listDue(now, limit);

  let sent = 0;
  let cancelled = 0;
  let skipped = 0;

  for (const notification of due) {
    if (notification.type === 'WORKOUT_FOLLOW_UP' && notification.workoutSessionId) {
      const detail = await repositories.workouts.findById(notification.workoutSessionId);

      if (!detail) {
        await repositories.notifications.cancel(notification.id, now);
        cancelled += 1;
        continue;
      }

      const state = {
        status: detail.session.status,
        hasLog: detail.log !== null,
        scheduledFor: detail.session.scheduledFor,
        followUpSentAt: notification.sentAt,
        followUpCancelledAt: notification.cancelledAt,
      };

      if (shouldCancelFollowUp(state)) {
        await repositories.notifications.cancel(notification.id, now);
        cancelled += 1;
        continue;
      }
    }

    if (notification.type === 'WORKOUT_REMINDER' && notification.workoutSessionId) {
      const detail = await repositories.workouts.findById(notification.workoutSessionId);
      // No point reminding someone about a session they have already recorded.
      if (detail && isResolved(detail.session.status)) {
        await repositories.notifications.cancel(notification.id, now);
        cancelled += 1;
        continue;
      }
    }

    const user = await repositories.users.findById(notification.userId);
    if (!user) {
      await repositories.notifications.cancel(notification.id, now);
      cancelled += 1;
      continue;
    }

    const delivered = await deliver({
      id: notification.id,
      channel: notification.channel,
      title: notification.title,
      message: notification.message,
      recipientEmail: user.email,
      recipientName: user.name,
    });

    if (!delivered && notification.channel !== 'IN_APP') {
      skipped += 1;
      continue;
    }

    await repositories.notifications.markSent(notification.id, now);
    sent += 1;
  }

  return { sent, cancelled, skipped };
}

/** The notification centre view. */
export async function listNotifications(
  repositories: Repositories,
  userId: string,
  limit = 50,
): Promise<NotificationRecord[]> {
  return repositories.notifications.list(userId, { limit });
}

export async function unreadCount(
  repositories: Repositories,
  userId: string,
): Promise<number> {
  return repositories.notifications.countUnread(userId);
}

/** Creates an ad-hoc coach note, delivered immediately. */
export async function createCoachNote(
  repositories: Repositories,
  userId: string,
  title: string,
  message: string,
  now = new Date(),
): Promise<NotificationRecord> {
  return repositories.notifications.create({
    userId,
    type: 'COACH_NOTE',
    channel: 'IN_APP',
    title,
    message,
    scheduledFor: now,
    sentAt: now,
    readAt: null,
    cancelledAt: null,
    workoutSessionId: null,
  });
}
