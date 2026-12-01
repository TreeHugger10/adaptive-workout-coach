import { isSameZonedDay, startOfZonedDay, addZonedDays } from '@/lib/time/zoned';
import { rankByNeed, summariseLevels } from '@/lib/workout-engine/coverage';
import type { CardioLoad } from '@/lib/workout-engine/cardio';
import { notFound } from '@/lib/errors';
import type {
  CoverageLevel,
  MuscleCoverageScore,
  Weekday,
  WorkoutStatus,
} from '@/types/domain';
import type { NotificationRecord, UserRecord, WorkoutDetail } from '../ports/models';
import type { Repositories } from '../ports/repository';
import { currentCardioLoad } from './activities';
import { loadMuscleCoverage } from './context';
import { listUpcoming } from './schedules';
import type { ScheduleSlot } from '@/lib/scheduling/slots';

/**
 * Dashboard assembly.
 *
 * One query pass that produces everything the dashboard renders, so the page
 * component stays declarative and the "what is my status today?" rule lives in
 * one testable place rather than being re-derived in JSX.
 */

export const CONSISTENCY_WINDOW_DAYS = 28;

export type TodayStatus =
  | 'workout_scheduled_today'
  | 'workout_waiting_to_be_logged'
  | 'workout_completed'
  | 'workout_partial'
  | 'workout_skipped'
  | 'rest_day';

export const TODAY_STATUS_LABELS: Record<TodayStatus, string> = {
  workout_scheduled_today: 'Workout scheduled today',
  workout_waiting_to_be_logged: 'Workout waiting to be logged',
  workout_completed: 'Workout completed',
  workout_partial: 'Partial workout logged',
  workout_skipped: 'Workout skipped',
  rest_day: 'Rest day',
};

export interface ConsistencySummary {
  /** Logged sessions in a row, counting back from the most recent. */
  readonly streak: number;
  readonly completedInWindow: number;
  readonly partialInWindow: number;
  readonly skippedInWindow: number;
  readonly windowDays: number;
}

export interface DashboardData {
  readonly user: UserRecord;
  readonly todayStatus: TodayStatus;
  readonly todayWorkout: WorkoutDetail | null;
  readonly nextWorkout: WorkoutDetail | null;
  readonly recentWorkouts: readonly WorkoutDetail[];
  readonly coverage: readonly MuscleCoverageScore[];
  readonly coverageLevels: Record<CoverageLevel, number>;
  readonly neglected: readonly MuscleCoverageScore[];
  readonly consistency: ConsistencySummary;
  readonly upcoming: readonly ScheduleSlot[];
  readonly scheduledWeekdays: readonly Weekday[];
  readonly unreadNotifications: number;
  readonly pendingFollowUp: NotificationRecord | null;
  readonly cardioLoad: CardioLoad;
}

/** Derives today's headline status from the day's session and the schedule. */
export function deriveTodayStatus(
  todayWorkout: WorkoutDetail | null,
  hasScheduleToday: boolean,
  now: Date,
): TodayStatus {
  if (todayWorkout) {
    const { status, scheduledFor } = todayWorkout.session;
    if (status === 'COMPLETED') return 'workout_completed';
    if (status === 'PARTIAL') return 'workout_partial';
    if (status === 'SKIPPED') return 'workout_skipped';
    return scheduledFor.getTime() <= now.getTime()
      ? 'workout_waiting_to_be_logged'
      : 'workout_scheduled_today';
  }

  return hasScheduleToday ? 'workout_scheduled_today' : 'rest_day';
}

/**
 * Consecutive logged sessions, newest first.
 *
 * A skipped session breaks the streak; a partial one does not, because
 * completing part of a flexible pool is the product working as designed.
 */
export function computeStreak(sessions: readonly WorkoutDetail[]): number {
  let streak = 0;
  for (const detail of sessions) {
    const status = detail.session.status;
    if (status === 'COMPLETED' || status === 'PARTIAL') streak += 1;
    else break;
  }
  return streak;
}

function countByStatus(
  sessions: readonly WorkoutDetail[],
  status: WorkoutStatus,
): number {
  return sessions.filter((detail) => detail.session.status === status).length;
}

export async function loadDashboard(
  repositories: Repositories,
  userId: string,
  now = new Date(),
): Promise<DashboardData> {
  const user = await repositories.users.findById(userId);
  if (!user) throw notFound(`User not found: ${userId}`);

  const dayStart = startOfZonedDay(now, user.timezone);
  const dayEnd = addZonedDays(dayStart, user.timezone, 1);
  const windowStart = new Date(now.getTime() - CONSISTENCY_WINDOW_DAYS * 86_400_000);

  const [todaySessions, windowSessions, recentWorkouts, coverage, upcoming, unread, cardioLoad] =
    await Promise.all([
      repositories.workouts.list(userId, { from: dayStart, to: dayEnd }),
      repositories.workouts.list(userId, { from: windowStart }),
      repositories.workouts.list(userId, { limit: 5 }),
      loadMuscleCoverage(repositories, userId, now),
      listUpcoming(repositories, userId, now, 3),
      repositories.notifications.countUnread(userId),
      currentCardioLoad(repositories, userId, now),
    ]);

  const todayWorkout = todaySessions[0] ?? null;

  const schedules = await repositories.schedules.list(userId);
  const scheduledWeekdays = [
    ...new Set(schedules.filter((s) => s.enabled).map((s) => s.weekday)),
  ].sort((a, b) => a - b);

  const hasScheduleToday = upcoming.some((slot) =>
    isSameZonedDay(slot.scheduledFor, now, user.timezone),
  );

  // The next planned session, unless that *is* today's - the today card already
  // shows that one, and repeating it reads as two different workouts.
  const nextPlanned = await repositories.workouts.findNextPlanned(userId, now);
  const nextWorkout =
    nextPlanned && nextPlanned.session.id !== todayWorkout?.session.id ? nextPlanned : null;

  const loggedSessions = windowSessions.filter((detail) => detail.session.status !== 'PLANNED');

  const pendingFollowUp = await findPendingFollowUp(repositories, userId);

  return {
    user,
    todayStatus: deriveTodayStatus(todayWorkout, hasScheduleToday, now),
    todayWorkout,
    nextWorkout,
    recentWorkouts,
    coverage,
    coverageLevels: summariseLevels(coverage),
    neglected: rankByNeed(coverage).slice(0, 4),
    consistency: {
      streak: computeStreak(loggedSessions),
      completedInWindow: countByStatus(windowSessions, 'COMPLETED'),
      partialInWindow: countByStatus(windowSessions, 'PARTIAL'),
      skippedInWindow: countByStatus(windowSessions, 'SKIPPED'),
      windowDays: CONSISTENCY_WINDOW_DAYS,
    },
    upcoming,
    scheduledWeekdays,
    unreadNotifications: unread,
    pendingFollowUp,
    cardioLoad,
  };
}

/** The oldest delivered, unanswered 24-hour check-in, if there is one. */
export async function findPendingFollowUp(
  repositories: Repositories,
  userId: string,
): Promise<NotificationRecord | null> {
  const notifications = await repositories.notifications.list(userId, { limit: 30 });

  for (const notification of notifications) {
    if (notification.type !== 'WORKOUT_FOLLOW_UP') continue;
    if (notification.sentAt === null) continue;
    if (!notification.workoutSessionId) continue;

    const detail = await repositories.workouts.findById(notification.workoutSessionId);
    if (!detail) continue;
    if (detail.session.status !== 'PLANNED' || detail.log) continue;

    return notification;
  }

  return null;
}
