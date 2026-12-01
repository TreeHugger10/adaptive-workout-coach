import { EXERCISE_LIBRARY } from '@/data/exercises';
import { occurrencesBetween, zonedTimeToUtc, toZonedParts } from '@/lib/time/zoned';
import type { LogOutcome } from '@/lib/workout-engine/logging';
import type { ActivityIntensity, ActivityType, Weekday } from '@/types/domain';
import type { UserRecord } from '../ports/models';
import type { Repositories } from '../ports/repository';
import { completeOnboarding } from '../services/onboarding';
import { runSchedulerTick } from '../services/scheduler';
import { generateWorkoutForUser, logWorkout } from '../services/workouts';

/**
 * Demo data.
 *
 * Built by driving the real application services rather than by inserting
 * hand-written rows: every historical workout is produced by the actual workout
 * engine and logged through the actual logging path, and the upcoming session
 * and notifications come from a real scheduler tick.
 *
 * That matters for two reasons. The demo shows genuine adaptive behaviour -
 * each session is biased by what the previous ones actually covered - and the
 * seed doubles as an end-to-end exercise of the whole stack.
 *
 * The scenario follows the product spec's demo user: dumbbells and bodyweight,
 * two to three sessions a week, a recreational runner, flexible full-body
 * pools, usually completing five to seven of ten options, core every session.
 */

export const DEMO_EMAIL = 'demo@adaptive-workout-coach.dev';
export const DEMO_NAME = 'Sam Rivera';
export const DEMO_TIMEZONE = 'America/New_York';

/** Mon / Wed 16:30 plus Sat 09:00. */
const DEMO_SCHEDULE: readonly { weekday: Weekday; localTime: string }[] = [
  { weekday: 1, localTime: '16:30' },
  { weekday: 3, localTime: '16:30' },
  { weekday: 6, localTime: '09:00' },
];

const HISTORY_DAYS = 21;

interface HistoryStep {
  readonly outcome: LogOutcome;
  readonly numbers: readonly number[];
  readonly perceivedDifficulty?: number;
  readonly durationMinutes?: number;
  readonly notes?: string;
}

/**
 * What the demo user did in each past session, oldest first.
 *
 * Chosen to look like a real person working through a flexible pool: five to
 * seven of ten, core usually included, never the same shape twice, with one
 * partial, one skipped and one "did something else".
 */
const HISTORY_PLAN: readonly HistoryStep[] = [
  {
    outcome: 'completed',
    numbers: [1, 2, 3, 4, 6, 8],
    perceivedDifficulty: 6,
    durationMinutes: 42,
  },
  {
    outcome: 'completed',
    numbers: [1, 3, 4, 5, 8, 10],
    perceivedDifficulty: 7,
    durationMinutes: 45,
  },
  {
    outcome: 'partial',
    numbers: [1, 4, 5],
    perceivedDifficulty: 4,
    durationMinutes: 20,
    notes: 'Short on time, got the main lifts in.',
  },
  {
    outcome: 'completed',
    numbers: [2, 3, 5, 6, 7, 9, 10],
    perceivedDifficulty: 7,
    durationMinutes: 52,
  },
  { outcome: 'skipped', numbers: [], notes: 'Long run the day before, legs were done.' },
  {
    outcome: 'completed',
    numbers: [1, 2, 4, 5, 7, 8],
    perceivedDifficulty: 6,
    durationMinutes: 44,
  },
  {
    outcome: 'different',
    numbers: [3, 6],
    perceivedDifficulty: 5,
    durationMinutes: 30,
    notes: 'Did a hotel-room session instead, kept the core work.',
  },
  {
    outcome: 'completed',
    numbers: [1, 3, 5, 6, 9, 10],
    perceivedDifficulty: 6,
    durationMinutes: 46,
  },
];

/**
 * A session must be this old for its 24-hour check-in to have fired.
 *
 * The seed leaves the newest session older than this unlogged, so the demo
 * always opens with a real pending check-in regardless of which weekday it is
 * seeded on.
 */
const UNLOGGED_MIN_AGE_MS = 30 * 3_600_000;

/** Runs and walks on the days between strength sessions. */
const ACTIVITY_PLAN: readonly {
  readonly daysAgo: number;
  readonly type: ActivityType;
  readonly localTime: string;
  readonly durationMinutes: number;
  readonly distance: number | null;
  readonly intensity: ActivityIntensity;
  readonly notes?: string;
}[] = [
  {
    daysAgo: 20,
    type: 'run',
    localTime: '07:15',
    durationMinutes: 38,
    distance: 3.6,
    intensity: 'easy',
  },
  {
    daysAgo: 18,
    type: 'run',
    localTime: '07:00',
    durationMinutes: 50,
    distance: 5.1,
    intensity: 'moderate',
  },
  {
    daysAgo: 16,
    type: 'walk',
    localTime: '12:30',
    durationMinutes: 45,
    distance: 2.4,
    intensity: 'easy',
  },
  {
    daysAgo: 13,
    type: 'run',
    localTime: '08:00',
    durationMinutes: 62,
    distance: 6.5,
    intensity: 'hard',
    notes: 'Longest run so far in the 10K block.',
  },
  {
    daysAgo: 11,
    type: 'run',
    localTime: '07:10',
    durationMinutes: 35,
    distance: 3.3,
    intensity: 'easy',
  },
  {
    daysAgo: 9,
    type: 'run',
    localTime: '07:30',
    durationMinutes: 44,
    distance: 4.6,
    intensity: 'hard',
    notes: 'Intervals: 6 x 800m.',
  },
  {
    daysAgo: 6,
    type: 'run',
    localTime: '07:05',
    durationMinutes: 40,
    distance: 3.9,
    intensity: 'easy',
  },
  {
    daysAgo: 4,
    type: 'skating',
    localTime: '18:00',
    durationMinutes: 50,
    distance: null,
    intensity: 'moderate',
  },
  {
    daysAgo: 2,
    type: 'run',
    localTime: '07:20',
    durationMinutes: 55,
    distance: 5.6,
    intensity: 'moderate',
  },
  {
    daysAgo: 1,
    type: 'walk',
    localTime: '17:45',
    durationMinutes: 30,
    distance: 1.6,
    intensity: 'easy',
  },
];

export interface SeedResult {
  readonly user: UserRecord;
  readonly exerciseCount: number;
  readonly workoutsLogged: number;
  readonly activitiesLogged: number;
  readonly upcomingWorkouts: number;
}

async function ensureDemoUser(repositories: Repositories): Promise<UserRecord> {
  const existing = await repositories.users.findByEmail(DEMO_EMAIL);
  if (existing) return existing;

  return repositories.users.create({
    email: DEMO_EMAIL,
    name: DEMO_NAME,
    // No password: the demo account is reached through the demo sign-in button,
    // which is itself gated behind ENABLE_DEMO_LOGIN.
    passwordHash: null,
    timezone: DEMO_TIMEZONE,
    isDemo: true,
  });
}

/**
 * Seeds the exercise library and the demo user.
 *
 * Idempotent: running it again upserts the library and leaves an existing demo
 * user's history alone.
 */
export async function seedDemoData(
  repositories: Repositories,
  now = new Date(),
): Promise<SeedResult> {
  const exerciseCount = await repositories.exercises.upsertMany(EXERCISE_LIBRARY);

  const user = await ensureDemoUser(repositories);

  const alreadySeeded = await repositories.workouts.list(user.id, { limit: 1 });
  if (alreadySeeded.length > 0) {
    return {
      user,
      exerciseCount,
      workoutsLogged: 0,
      activitiesLogged: 0,
      upcomingWorkouts: 0,
    };
  }

  await completeOnboarding(repositories, user.id, {
    name: DEMO_NAME,
    timezone: DEMO_TIMEZONE,
    equipment: ['bodyweight', 'dumbbells'],
    goals: ['general_fitness', 'running_support', 'race_10k', 'consistency'],
    weeklyFrequency: 3,
    workoutDays: DEMO_SCHEDULE.map((slot) => slot.weekday),
    workoutTime: '16:30',
    sessionMinutes: 45,
    workoutStyle: 'flexible_pool',
    dislikedExercises: ['bench-dip'],
    cannotDoExercises: ['hollow-body-hold'],
    avoidEquipment: [],
    limitations: 'Prefers to keep jumping and high-impact work out of strength days.',
    substitutions: 'Swap overhead pressing for floor pressing if the shoulder feels cranky.',
    runs: true,
    cardio: {
      runDays: [2, 4, 0],
      weeklyDistance: 14,
      distanceUnit: 'mi',
      trainingGoal: 'First 10K in about eight weeks.',
      recentRaces: '5K in 27:40 two months ago.',
      cardioTypes: ['run', 'walk', 'skating'],
    },
    notes: 'Happy with a flexible pool. Wants core work every session.',
  });

  // The Saturday 09:00 slot is not in the onboarding single-time form, so it is
  // added directly - a user would do this on the Schedule page.
  await repositories.schedules.create({
    userId: user.id,
    weekday: 6,
    localTime: '09:00',
    enabled: true,
  });
  // Remove the Saturday 16:30 row that the onboarding step created.
  const schedules = await repositories.schedules.list(user.id);
  for (const schedule of schedules) {
    if (schedule.weekday === 6 && schedule.localTime === '16:30') {
      await repositories.schedules.remove(schedule.id);
    }
  }

  /* --------------------------------------------------------- activities */

  for (const activity of ACTIVITY_PLAN) {
    const day = new Date(now.getTime() - activity.daysAgo * 86_400_000);
    const parts = toZonedParts(day, DEMO_TIMEZONE);
    const [hour, minute] = activity.localTime.split(':').map(Number);

    await repositories.activities.create({
      userId: user.id,
      activityType: activity.type,
      occurredAt: zonedTimeToUtc(DEMO_TIMEZONE, {
        year: parts.year,
        month: parts.month,
        day: parts.day,
        hour: hour ?? 7,
        minute: minute ?? 0,
      }),
      durationMinutes: activity.durationMinutes,
      distanceValue: activity.distance,
      distanceUnit: activity.distance === null ? null : 'mi',
      intensity: activity.intensity,
      notes: activity.notes ?? null,
    });
  }

  /* ----------------------------------------------- historical workouts */

  const currentSchedules = await repositories.schedules.list(user.id);

  const pastSlots = currentSchedules
    .flatMap((schedule) =>
      occurrencesBetween(
        new Date(now.getTime() - HISTORY_DAYS * 86_400_000),
        new Date(now.getTime() - 3_600_000),
        DEMO_TIMEZONE,
        schedule.weekday,
        schedule.localTime,
      ).map((scheduledFor) => ({ scheduleId: schedule.id, scheduledFor })),
    )
    .sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime());

  // Align the plan with however many slots the last three weeks actually
  // contain, keeping the most recent ones. One extra slot is kept for the
  // deliberately unlogged session.
  const slots = pastSlots.slice(-(HISTORY_PLAN.length + 1));

  // The newest session old enough for its check-in to have fired is left
  // unlogged, which is what the dashboard's pending follow-up comes from.
  let unloggedIndex = -1;
  for (let index = slots.length - 1; index >= 0; index -= 1) {
    if (now.getTime() - slots[index]!.scheduledFor.getTime() > UNLOGGED_MIN_AGE_MS) {
      unloggedIndex = index;
      break;
    }
  }

  let workoutsLogged = 0;
  let planCursor = 0;

  for (const [index, slot] of slots.entries()) {
    const detail = await generateWorkoutForUser(repositories, user.id, {
      scheduledFor: slot.scheduledFor,
      // Generating "as of" the slot time is what makes the adaptation real:
      // each session only knows about the sessions before it.
      now: slot.scheduledFor,
      scheduleId: slot.scheduleId,
    });

    if (index === unloggedIndex) continue;

    const step = HISTORY_PLAN[planCursor % HISTORY_PLAN.length]!;
    planCursor += 1;

    const poolSize = detail.exercises.length;
    const numbers = step.numbers.filter((number) => number <= poolSize);

    await logWorkout(repositories, user.id, {
      workoutId: detail.session.id,
      outcome: step.outcome,
      completedNumbers: numbers,
      notes: step.notes ?? null,
      perceivedDifficulty: step.perceivedDifficulty ?? null,
      durationMinutes: step.durationMinutes ?? null,
      now: new Date(slot.scheduledFor.getTime() + 75 * 60_000),
    });

    workoutsLogged += 1;
  }

  /* ---------------------------------------------------- upcoming state */

  // A real tick creates the next session and delivers the reminders plus the
  // one 24-hour check-in that is now overdue.
  await runSchedulerTick(repositories, now);

  const upcoming = await repositories.workouts.list(user.id, { statuses: ['PLANNED'] });

  // Re-read: onboarding stamped `onboardedAt` and the name after `user` was
  // captured, and callers rely on the returned record being current.
  const seeded = (await repositories.users.findById(user.id)) ?? user;

  return {
    user: seeded,
    exerciseCount,
    workoutsLogged,
    activitiesLogged: ACTIVITY_PLAN.length,
    upcomingWorkouts: upcoming.length,
  };
}
