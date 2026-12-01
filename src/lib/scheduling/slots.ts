import { nextOccurrence, occurrencesBetween } from '@/lib/time/zoned';
import type { Weekday } from '@/types/domain';

/**
 * Turning recurring schedule rows into concrete instants.
 *
 * A schedule row says "Monday at 16:30"; the application needs "2026-03-16
 * 20:30 UTC". That conversion is timezone- and DST-sensitive, so it lives here
 * as pure functions over `src/lib/time/zoned.ts` and is unit-tested directly.
 */

/** How far ahead workouts are generated, so the dashboard has today's session. */
export const GENERATION_LEAD_HOURS = 36;

/**
 * How far back a tick will still generate a missed slot.
 *
 * Covers a worker that was down for a few hours without resurrecting a workout
 * from last week.
 */
export const GENERATION_CATCH_UP_HOURS = 12;

export interface ScheduleSlotSource {
  readonly id: string;
  readonly userId: string;
  readonly weekday: Weekday;
  readonly localTime: string;
  readonly enabled: boolean;
}

export interface ScheduleSlot {
  readonly scheduleId: string;
  readonly userId: string;
  readonly scheduledFor: Date;
  readonly weekday: Weekday;
  readonly localTime: string;
}

/**
 * Every occurrence of the given schedules inside the window, oldest first.
 *
 * `timezoneForUser` is a lookup rather than a field because one tick processes
 * many users, each with their own timezone.
 */
export function slotsInWindow(
  schedules: readonly ScheduleSlotSource[],
  timezoneForUser: (userId: string) => string | undefined,
  from: Date,
  until: Date,
): ScheduleSlot[] {
  const slots: ScheduleSlot[] = [];

  for (const schedule of schedules) {
    if (!schedule.enabled) continue;

    const timezone = timezoneForUser(schedule.userId);
    if (!timezone) continue;

    for (const scheduledFor of occurrencesBetween(
      from,
      until,
      timezone,
      schedule.weekday,
      schedule.localTime,
    )) {
      slots.push({
        scheduleId: schedule.id,
        userId: schedule.userId,
        scheduledFor,
        weekday: schedule.weekday,
        localTime: schedule.localTime,
      });
    }
  }

  return slots.sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime());
}

/** The window a scheduler tick at `now` is responsible for. */
export function generationWindow(now: Date): { from: Date; until: Date } {
  return {
    from: new Date(now.getTime() - GENERATION_CATCH_UP_HOURS * 3_600_000),
    until: new Date(now.getTime() + GENERATION_LEAD_HOURS * 3_600_000),
  };
}

/** The next few upcoming slots for one user, for the dashboard and schedule page. */
export function upcomingSlots(
  schedules: readonly ScheduleSlotSource[],
  timezone: string,
  from: Date,
  count = 3,
): ScheduleSlot[] {
  const enabled = schedules.filter((schedule) => schedule.enabled);
  if (enabled.length === 0) return [];

  return enabled
    .map((schedule) => ({
      scheduleId: schedule.id,
      userId: schedule.userId,
      scheduledFor: nextOccurrence(from, timezone, schedule.weekday, schedule.localTime),
      weekday: schedule.weekday,
      localTime: schedule.localTime,
    }))
    .sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime())
    .slice(0, count);
}

/**
 * Weekly training frequency implied by the enabled schedule rows.
 *
 * Used to sanity-check the stated frequency against the actual schedule, which
 * the settings page surfaces as a gentle mismatch note.
 */
export function scheduledDaysPerWeek(schedules: readonly ScheduleSlotSource[]): number {
  const days = new Set(
    schedules.filter((schedule) => schedule.enabled).map((schedule) => schedule.weekday),
  );
  return days.size;
}
