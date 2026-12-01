import { EXERCISE_LIBRARY, requireExercise } from '@/data/exercises';
import { filterCompatibleExercises } from '@/lib/workout-engine/equipment';
import { fitShapeToCandidates, sessionShape } from '@/lib/workout-engine/sizing';
import type {
  EngineProfile,
  RecentActivity,
  RecentWorkout,
  WorkoutGenerationInput,
} from '@/lib/workout-engine/types';
import { computeMuscleCoverage, type CoverageContribution } from '@/lib/workout-engine/coverage';
import type { MuscleCoverageScore } from '@/types/domain';

export const NOW = new Date('2026-03-16T17:00:00.000Z');

export function makeProfile(overrides: Partial<EngineProfile> = {}): EngineProfile {
  return {
    userId: 'user_test',
    timezone: 'America/New_York',
    equipment: ['bodyweight', 'dumbbells'],
    excludedEquipment: [],
    goals: ['general_fitness'],
    sessionMinutes: 45,
    workoutStyle: 'flexible_pool',
    excludedExerciseSlugs: [],
    restrictionNotes: [],
    excludedMuscleGroups: [],
    runs: false,
    weeklyFrequency: 3,
    ...overrides,
  };
}

export function makeRecentWorkout(overrides: Partial<RecentWorkout> = {}): RecentWorkout {
  const completedSlugs = overrides.completedSlugs ?? [];
  return {
    id: 'session_test',
    performedAt: new Date(NOW.getTime() - 2 * 86_400_000),
    status: 'COMPLETED',
    poolSlugs: overrides.poolSlugs ?? completedSlugs,
    completedSlugs,
    setsBySlug: Object.fromEntries(completedSlugs.map((slug) => [slug, 3])),
    ...overrides,
  };
}

export function makeActivity(overrides: Partial<RecentActivity> = {}): RecentActivity {
  return {
    id: 'activity_test',
    type: 'run',
    occurredAt: new Date(NOW.getTime() - 86_400_000),
    durationMinutes: 45,
    distance: { value: 5, unit: 'mi' },
    intensity: 'moderate',
    notes: null,
    ...overrides,
  };
}

/** Coverage built from completed slugs, as the real service does. */
export function coverageFrom(
  workouts: readonly RecentWorkout[],
  now: Date = NOW,
): MuscleCoverageScore[] {
  const contributions: CoverageContribution[] = workouts.flatMap((workout) =>
    workout.completedSlugs.map((slug) => ({
      exercise: requireExercise(slug),
      sets: workout.setsBySlug[slug] ?? 3,
      performedAt: workout.performedAt,
    })),
  );
  return computeMuscleCoverage(contributions, now);
}

export interface BuildInputOptions {
  readonly profile?: Partial<EngineProfile>;
  readonly recentWorkouts?: readonly RecentWorkout[];
  readonly recentActivities?: readonly RecentActivity[];
  readonly now?: Date;
}

/** Assembles a realistic engine input, mirroring the production service. */
export function buildInput(options: BuildInputOptions = {}): WorkoutGenerationInput {
  const now = options.now ?? NOW;
  const profile = makeProfile(options.profile);
  const recentWorkouts = options.recentWorkouts ?? [];

  const candidates = filterCompatibleExercises(EXERCISE_LIBRARY, {
    equipment: profile.equipment,
    excludedEquipment: profile.excludedEquipment,
    excludedExerciseSlugs: profile.excludedExerciseSlugs,
    excludedMuscleGroups: profile.excludedMuscleGroups,
  });

  const runnerFocus = profile.runs || profile.workoutStyle === 'runner_support';
  const shape = fitShapeToCandidates(
    sessionShape(profile.sessionMinutes, { runnerFocus }),
    candidates.length,
  );

  return {
    now,
    scheduledFor: now,
    profile,
    candidates,
    allExercises: EXERCISE_LIBRARY,
    coverage: coverageFrom(recentWorkouts, now),
    recentWorkouts,
    recentActivities: options.recentActivities ?? [],
    shape,
  };
}
