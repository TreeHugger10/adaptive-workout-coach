import { forbidden, notFound } from '@/lib/errors';
import { zonedTimeToUtc } from '@/lib/time/zoned';
import type { ActivityCreateInput } from '@/lib/validation/forms';
import { computeCardioLoad, type CardioLoad } from '@/lib/workout-engine/cardio';
import type { ActivityRecord } from '../ports/models';
import type { Repositories } from '../ports/repository';
import { toRecentActivity } from './context';

/**
 * Manual cardio and activity logging.
 *
 * Entered by hand for the MVP. The records feed straight into the workout
 * engine's cardio calculation, which is why the local date and time are
 * converted to a UTC instant using the user's own timezone rather than the
 * server's.
 */

export const ACTIVITY_HISTORY_DAYS = 60;

export async function listActivities(
  repositories: Repositories,
  userId: string,
  limit = 50,
): Promise<ActivityRecord[]> {
  const since = new Date(Date.now() - ACTIVITY_HISTORY_DAYS * 86_400_000);
  return repositories.activities.list(userId, { since, limit });
}

export async function createActivity(
  repositories: Repositories,
  userId: string,
  input: ActivityCreateInput,
): Promise<ActivityRecord> {
  const user = await repositories.users.findById(userId);
  if (!user) throw notFound(`User not found: ${userId}`);

  const [year, month, day] = input.date.split('-').map(Number);
  const [hour, minute] = input.time.split(':').map(Number);

  const occurredAt = zonedTimeToUtc(user.timezone, {
    year: year ?? 1970,
    month: month ?? 1,
    day: day ?? 1,
    hour: hour ?? 12,
    minute: minute ?? 0,
  });

  return repositories.activities.create({
    userId,
    activityType: input.activityType,
    occurredAt,
    durationMinutes: input.durationMinutes,
    distanceValue: input.distanceValue,
    distanceUnit: input.distanceValue === null ? null : input.distanceUnit,
    intensity: input.intensity,
    notes: input.notes?.trim() || null,
  });
}

export async function removeActivity(
  repositories: Repositories,
  userId: string,
  id: string,
): Promise<void> {
  const activities = await repositories.activities.list(userId, { limit: 500 });
  const owned = activities.some((activity) => activity.id === id);
  if (!owned) throw forbidden('That activity belongs to someone else.');
  await repositories.activities.remove(id);
}

/** The current cardio load, shown on the dashboard so the bias is explainable. */
export async function currentCardioLoad(
  repositories: Repositories,
  userId: string,
  now = new Date(),
): Promise<CardioLoad> {
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const activities = await repositories.activities.list(userId, { since });
  return computeCardioLoad(activities.map(toRecentActivity), now);
}
