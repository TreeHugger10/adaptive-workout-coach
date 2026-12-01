import { notFound } from '@/lib/errors';
import { filterCompatibleExercises } from '@/lib/workout-engine/equipment';
import { computeMuscleCoverage, type CoverageContribution } from '@/lib/workout-engine/coverage';
import { fitShapeToCandidates, sessionShape } from '@/lib/workout-engine/sizing';
import { hasRunnerGoal } from '@/lib/workout-engine/bias';
import type {
  EngineProfile,
  RecentActivity,
  RecentWorkout,
  WorkoutGenerationInput,
} from '@/lib/workout-engine/types';
import { equipmentTypeSchema } from '@/lib/validation/domain';
import {
  DEFAULT_SESSION_MINUTES,
  DEFAULT_WORKOUT_STYLE,
  type EquipmentType,
  type Exercise,
  type MuscleCoverageScore,
} from '@/types/domain';
import type {
  ActivityRecord,
  RestrictionRecord,
  UserProfileRecord,
  UserRecord,
  WorkoutDetail,
} from '../ports/models';
import type { Repositories } from '../ports/repository';

/**
 * Context assembly.
 *
 * The workout engine is pure, so something has to read the database and hand it
 * a complete, flat input. That is this module's only job. Keeping it separate
 * means both the generation path and the dashboard can reuse exactly the same
 * view of the user, with no risk of the two disagreeing.
 */

/** How many past sessions feed rotation and coverage. */
export const HISTORY_WINDOW = 6;
/** How far back activities are loaded for the cardio calculation. */
export const ACTIVITY_WINDOW_DAYS = 14;

export interface UserContext {
  readonly user: UserRecord;
  readonly profile: UserProfileRecord;
  readonly equipment: readonly EquipmentType[];
  readonly restrictions: readonly RestrictionRecord[];
  readonly engineProfile: EngineProfile;
}

export function defaultProfile(userId: string): UserProfileRecord {
  return {
    userId,
    sessionMinutes: DEFAULT_SESSION_MINUTES,
    workoutStyle: DEFAULT_WORKOUT_STYLE,
    goals: ['general_fitness'],
    weeklyFrequency: 3,
    runs: false,
    cardioPattern: null,
    notes: null,
  };
}

/** Splits stored restrictions into the shapes the engine and the AI each need. */
export function partitionRestrictions(restrictions: readonly RestrictionRecord[]): {
  excludedExerciseSlugs: string[];
  excludedEquipment: EquipmentType[];
  notes: string[];
} {
  const excludedExerciseSlugs: string[] = [];
  const excludedEquipment: EquipmentType[] = [];
  const notes: string[] = [];

  for (const restriction of restrictions) {
    if (restriction.kind === 'avoid_equipment') {
      const parsed = equipmentTypeSchema.safeParse(restriction.restrictionText);
      if (parsed.success) excludedEquipment.push(parsed.data);
      else notes.push(restriction.restrictionText);
      continue;
    }

    if (restriction.exerciseId) {
      excludedExerciseSlugs.push(restriction.exerciseId);
      continue;
    }

    // Free text that does not name a library exercise cannot be enforced
    // mechanically, so it is passed to the AI as guidance and shown in the UI.
    if (restriction.restrictionText.trim()) notes.push(restriction.restrictionText.trim());
  }

  return { excludedExerciseSlugs, excludedEquipment, notes };
}

export async function loadUserContext(
  repositories: Repositories,
  userId: string,
): Promise<UserContext> {
  const user = await repositories.users.findById(userId);
  if (!user) throw notFound(`User not found: ${userId}`);

  const [storedProfile, equipmentRows, restrictions] = await Promise.all([
    repositories.users.getProfile(userId),
    repositories.users.listEquipment(userId),
    repositories.users.listRestrictions(userId),
  ]);

  const profile = storedProfile ?? defaultProfile(userId);
  const equipment = equipmentRows.map((row) => row.equipmentType);
  const partitioned = partitionRestrictions(restrictions);

  const engineProfile: EngineProfile = {
    userId,
    timezone: user.timezone,
    equipment,
    excludedEquipment: partitioned.excludedEquipment,
    goals: profile.goals,
    sessionMinutes: profile.sessionMinutes,
    workoutStyle: profile.workoutStyle,
    excludedExerciseSlugs: partitioned.excludedExerciseSlugs,
    restrictionNotes: partitioned.notes,
    // Limitations are expressed as notes rather than hard muscle exclusions:
    // the app does not ask for medical detail, so it does not infer from it.
    excludedMuscleGroups: [],
    runs: profile.runs || hasRunnerGoal(profile.goals),
    weeklyFrequency: profile.weeklyFrequency,
  };

  return { user, profile, equipment, restrictions, engineProfile };
}

/** Maps a stored workout onto the engine's history shape. */
export function toRecentWorkout(detail: WorkoutDetail): RecentWorkout {
  const completed = detail.exercises.filter((exercise) => exercise.completed);

  return {
    id: detail.session.id,
    performedAt: detail.log?.completedAt ?? detail.session.scheduledFor,
    status: detail.session.status,
    poolSlugs: detail.exercises.map((exercise) => exercise.exerciseId),
    completedSlugs: completed.map((exercise) => exercise.exerciseId),
    setsBySlug: Object.fromEntries(
      completed.map((exercise) => [exercise.exerciseId, exercise.sets]),
    ),
  };
}

export function toRecentActivity(record: ActivityRecord): RecentActivity {
  return {
    id: record.id,
    type: record.activityType,
    occurredAt: record.occurredAt,
    durationMinutes: record.durationMinutes,
    distance:
      record.distanceValue !== null && record.distanceUnit !== null
        ? { value: record.distanceValue, unit: record.distanceUnit }
        : null,
    intensity: record.intensity,
    notes: record.notes,
  };
}

/** Coverage contributions from completed exercises across a set of sessions. */
export function toCoverageContributions(
  details: readonly WorkoutDetail[],
  library: ReadonlyMap<string, Exercise>,
): CoverageContribution[] {
  const contributions: CoverageContribution[] = [];

  for (const detail of details) {
    const performedAt = detail.log?.completedAt ?? detail.session.scheduledFor;
    for (const exercise of detail.exercises) {
      if (!exercise.completed) continue;
      const libraryExercise = library.get(exercise.exerciseId);
      if (!libraryExercise) continue;
      contributions.push({ exercise: libraryExercise, sets: exercise.sets, performedAt });
    }
  }

  return contributions;
}

export interface GenerationContext {
  readonly input: WorkoutGenerationInput;
  readonly context: UserContext;
  readonly history: readonly WorkoutDetail[];
}

/**
 * Builds a complete engine input for one user at one moment.
 *
 * Note the ordering: the library is filtered to compatible exercises *before*
 * anything else happens, so neither the deterministic selector nor any AI
 * provider ever sees an exercise the user cannot do.
 */
export async function buildGenerationInput(
  repositories: Repositories,
  userId: string,
  scheduledFor: Date,
  now: Date,
): Promise<GenerationContext> {
  const context = await loadUserContext(repositories, userId);

  const activitySince = new Date(now.getTime() - ACTIVITY_WINDOW_DAYS * 86_400_000);

  const [library, history, activities] = await Promise.all([
    repositories.exercises.listActive(),
    repositories.workouts.listRecent(userId, HISTORY_WINDOW),
    repositories.activities.list(userId, { since: activitySince }),
  ]);

  const libraryMap = new Map(library.map((exercise) => [exercise.slug, exercise]));

  const candidates = filterCompatibleExercises(library, {
    equipment: context.engineProfile.equipment,
    excludedEquipment: context.engineProfile.excludedEquipment,
    excludedExerciseSlugs: context.engineProfile.excludedExerciseSlugs,
    excludedMuscleGroups: context.engineProfile.excludedMuscleGroups,
  });

  const coverage = computeMuscleCoverage(
    toCoverageContributions(history, libraryMap),
    now,
  );

  const runnerFocus =
    context.engineProfile.runs || context.engineProfile.workoutStyle === 'runner_support';

  const shape = fitShapeToCandidates(
    sessionShape(context.engineProfile.sessionMinutes, { runnerFocus }),
    candidates.length,
  );

  return {
    context,
    history,
    input: {
      now,
      scheduledFor,
      profile: context.engineProfile,
      candidates,
      allExercises: library,
      coverage,
      recentWorkouts: history.map(toRecentWorkout),
      recentActivities: activities.map(toRecentActivity),
      shape,
    },
  };
}

/** Current muscle coverage for a user, used by the dashboard and balance page. */
export async function loadMuscleCoverage(
  repositories: Repositories,
  userId: string,
  now: Date,
): Promise<MuscleCoverageScore[]> {
  const [library, history] = await Promise.all([
    repositories.exercises.listActive(),
    repositories.workouts.listRecent(userId, HISTORY_WINDOW),
  ]);

  const libraryMap = new Map(library.map((exercise) => [exercise.slug, exercise]));
  return computeMuscleCoverage(toCoverageContributions(history, libraryMap), now);
}
