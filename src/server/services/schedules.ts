import { AppError, forbidden, notFound } from '@/lib/errors';
import { upcomingSlots, type ScheduleSlot } from '@/lib/scheduling/slots';
import { nextOccurrence } from '@/lib/time/zoned';
import type { Weekday } from '@/types/domain';
import type { ScheduleRecord } from '../ports/models';
import type { Repositories } from '../ports/repository';

/**
 * Recurring workout schedules.
 *
 * A schedule row is "Monday at 16:30, enabled". Turning that into instants is
 * the job of `src/lib/scheduling/slots.ts`; this module owns ownership checks
 * and the small amount of state manipulation the schedule page needs.
 */

export interface ScheduleWithNext extends ScheduleRecord {
  readonly nextOccurrence: Date | null;
}

export async function listSchedules(
  repositories: Repositories,
  userId: string,
  now = new Date(),
): Promise<ScheduleWithNext[]> {
  const [user, schedules] = await Promise.all([
    repositories.users.findById(userId),
    repositories.schedules.list(userId),
  ]);
  if (!user) throw notFound(`User not found: ${userId}`);

  return schedules.map((schedule) => ({
    ...schedule,
    nextOccurrence: schedule.enabled
      ? nextOccurrence(now, user.timezone, schedule.weekday, schedule.localTime)
      : null,
  }));
}

export async function listUpcoming(
  repositories: Repositories,
  userId: string,
  now = new Date(),
  count = 3,
): Promise<ScheduleSlot[]> {
  const [user, schedules] = await Promise.all([
    repositories.users.findById(userId),
    repositories.schedules.list(userId),
  ]);
  if (!user) throw notFound(`User not found: ${userId}`);

  return upcomingSlots(schedules, user.timezone, now, count);
}

export async function addSchedule(
  repositories: Repositories,
  userId: string,
  input: { weekday: Weekday; localTime: string; enabled: boolean },
): Promise<ScheduleRecord> {
  return repositories.schedules.create({ userId, ...input });
}

/** Loads a schedule row and refuses to touch someone else's. */
async function ownedSchedule(
  repositories: Repositories,
  userId: string,
  id: string,
): Promise<ScheduleRecord> {
  const schedule = await repositories.schedules.findById(id);
  if (!schedule) throw notFound(`Schedule not found: ${id}`);
  if (schedule.userId !== userId) throw forbidden('That schedule belongs to someone else.');
  return schedule;
}

export async function updateSchedule(
  repositories: Repositories,
  userId: string,
  id: string,
  changes: { weekday?: Weekday; localTime?: string; enabled?: boolean },
): Promise<ScheduleRecord> {
  await ownedSchedule(repositories, userId, id);
  return repositories.schedules.update(id, changes);
}

export async function removeSchedule(
  repositories: Repositories,
  userId: string,
  id: string,
): Promise<void> {
  await ownedSchedule(repositories, userId, id);
  await repositories.schedules.remove(id);
}

/**
 * Whether the schedule matches the stated weekly frequency.
 *
 * Surfaced as a gentle note rather than an error: wanting three sessions a week
 * but only scheduling two is a valid thing to do.
 */
export function frequencyMismatch(
  schedules: readonly ScheduleRecord[],
  weeklyFrequency: number,
): string | null {
  const enabledDays = new Set(
    schedules.filter((schedule) => schedule.enabled).map((schedule) => schedule.weekday),
  ).size;

  if (enabledDays === weeklyFrequency) return null;
  if (enabledDays === 0) {
    return `You are aiming for ${weeklyFrequency} session${weeklyFrequency === 1 ? '' : 's'} a week but have no workout days scheduled yet.`;
  }
  if (enabledDays < weeklyFrequency) {
    return `You are aiming for ${weeklyFrequency} sessions a week and have ${enabledDays} scheduled.`;
  }
  return `You have ${enabledDays} workout days scheduled, more than the ${weeklyFrequency} a week you set as your target.`;
}

/** Guards against a schedule whose time cannot be resolved in the user's zone. */
export function assertResolvable(
  timezone: string,
  weekday: Weekday,
  localTime: string,
  now = new Date(),
): void {
  try {
    nextOccurrence(now, timezone, weekday, localTime);
  } catch (error) {
    throw new AppError('SCHEDULING', 'Could not resolve that schedule time', { cause: error });
  }
}
