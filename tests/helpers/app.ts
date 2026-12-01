import { EXERCISE_LIBRARY } from '@/data/exercises';
import { createMemoryRepositories, type MemoryRepositories } from '@/server/repositories/memory';
import type { Repositories } from '@/server/ports/repository';
import type { UserRecord } from '@/server/ports/models';
import { completeOnboarding } from '@/server/services/onboarding';
import type { OnboardingInput } from '@/lib/validation/forms';

/**
 * Integration-test harness.
 *
 * Tests run against the in-memory storage driver and the real services, the
 * real workout engine and the real scheduler. Nothing is mocked except the
 * clock, which is passed explicitly everywhere, so these tests exercise the
 * same code paths the deployed app does - no database required.
 */

export const TZ = 'America/New_York';

/** Monday 2026-03-16, 09:00 local (13:00 UTC). */
export const BASE_NOW = new Date('2026-03-16T13:00:00.000Z');

export function daysFromBase(days: number, hoursUtc = 13): Date {
  const base = new Date(BASE_NOW.getTime() + days * 86_400_000);
  base.setUTCHours(hoursUtc, 0, 0, 0);
  return base;
}

export async function freshApp(): Promise<MemoryRepositories> {
  const repositories = createMemoryRepositories();
  await repositories.exercises.upsertMany(EXERCISE_LIBRARY);
  return repositories;
}

export function onboardingInput(overrides: Partial<OnboardingInput> = {}): OnboardingInput {
  return {
    name: 'Test Person',
    timezone: TZ,
    equipment: ['bodyweight', 'dumbbells'],
    goals: ['general_fitness'],
    weeklyFrequency: 2,
    workoutDays: [1, 4],
    workoutTime: '16:30',
    sessionMinutes: 45,
    workoutStyle: 'flexible_pool',
    dislikedExercises: [],
    cannotDoExercises: [],
    avoidEquipment: [],
    limitations: '',
    substitutions: '',
    runs: false,
    notes: undefined,
    cardio: undefined,
    ...overrides,
  };
}

export interface TestUser {
  readonly repositories: MemoryRepositories;
  readonly user: UserRecord;
}

/** A signed-up, onboarded user ready for workout generation. */
export async function onboardedUser(
  overrides: Partial<OnboardingInput> = {},
  repositories?: MemoryRepositories,
): Promise<TestUser> {
  const repos = repositories ?? (await freshApp());

  const user = await repos.users.create({
    email: `test-${Math.random().toString(36).slice(2, 10)}@example.com`,
    name: 'Test Person',
    passwordHash: null,
    timezone: TZ,
  });

  await completeOnboarding(repos, user.id, onboardingInput(overrides));

  const refreshed = await repos.users.findById(user.id);
  if (!refreshed) throw new Error('User vanished after onboarding');

  return { repositories: repos, user: refreshed };
}

/** Convenience: the exercise numbers for a pool, as a user would pick them. */
export function pickNumbers(count: number, poolSize: number): number[] {
  const numbers: number[] = [];
  for (let n = 1; n <= poolSize && numbers.length < count; n += 2) numbers.push(n);
  for (let n = 2; n <= poolSize && numbers.length < count; n += 2) numbers.push(n);
  return numbers.sort((a, b) => a - b);
}

export type { Repositories };
