import type {
  ActivityIntensity,
  ActivityType,
  AiProviderId,
  CoreCategory,
  DistanceUnit,
  EquipmentType,
  Exercise,
  MuscleCoverageScore,
  MuscleGroup,
  RunnerSupportLevel,
  TrainingGoal,
  WorkoutStatus,
  WorkoutStyle,
} from '@/types/domain';

/** The user's training profile, flattened into exactly what the engine needs. */
export interface EngineProfile {
  readonly userId: string;
  readonly timezone: string;
  readonly equipment: readonly EquipmentType[];
  readonly excludedEquipment: readonly EquipmentType[];
  readonly goals: readonly TrainingGoal[];
  readonly sessionMinutes: number;
  readonly workoutStyle: WorkoutStyle;
  /** Slugs the user dislikes or cannot do. */
  readonly excludedExerciseSlugs: readonly string[];
  /** Free-text restrictions, passed to the AI as guidance but never parsed. */
  readonly restrictionNotes: readonly string[];
  /** Muscle groups not to load as a primary mover. */
  readonly excludedMuscleGroups: readonly MuscleGroup[];
  readonly runs: boolean;
  readonly weeklyFrequency: number;
}

/** A past session, reduced to what influences the next one. */
export interface RecentWorkout {
  readonly id: string;
  readonly performedAt: Date;
  readonly status: WorkoutStatus;
  /** Everything that was offered. */
  readonly poolSlugs: readonly string[];
  /** What the user actually ticked off. */
  readonly completedSlugs: readonly string[];
  /** Sets per completed slug, for volume-weighted coverage. */
  readonly setsBySlug: Readonly<Record<string, number>>;
}

export interface RecentActivity {
  readonly id: string;
  readonly type: ActivityType;
  readonly occurredAt: Date;
  readonly durationMinutes: number;
  readonly distance?: { readonly value: number; readonly unit: DistanceUnit } | null;
  readonly intensity: ActivityIntensity;
  readonly notes?: string | null;
}

/** Session shape derived from the user's chosen session length. */
export interface SessionShape {
  /** How many options to offer. */
  readonly poolSize: number;
  readonly workingSets: number;
  /** How many of the pool the user is expected to finish. */
  readonly targetCompleted: { readonly min: number; readonly max: number };
  readonly coreSlots: number;
  readonly runnerSlots: number;
}

export interface WorkoutGenerationInput {
  readonly now: Date;
  readonly scheduledFor: Date;
  readonly profile: EngineProfile;
  /** Already equipment- and restriction-filtered. The AI never sees anything else. */
  readonly candidates: readonly Exercise[];
  /**
   * The unfiltered library, used only to resolve slugs from past sessions whose
   * equipment the user may no longer have. Never a selection source.
   */
  readonly allExercises: readonly Exercise[];
  readonly coverage: readonly MuscleCoverageScore[];
  readonly recentWorkouts: readonly RecentWorkout[];
  readonly recentActivities: readonly RecentActivity[];
  readonly shape: SessionShape;
}

export interface GeneratedExercise {
  readonly number: number;
  /** Exercise slug. Always a real library id — validated before saving. */
  readonly exerciseId: string;
  readonly name: string;
  readonly sets: number;
  readonly reps: string;
  readonly muscleGroups: readonly MuscleGroup[];
  readonly equipment: readonly EquipmentType[];
  readonly coreCategory: CoreCategory | null;
  readonly runnerSupport: RunnerSupportLevel;
}

export interface GeneratedWorkout {
  readonly title: string;
  /** One or two plain sentences explaining why this workout looks like this. */
  readonly reasoningSummary: string;
  readonly focusMuscleGroups: readonly MuscleGroup[];
  readonly targetCompleted: { readonly min: number; readonly max: number };
  readonly exercises: readonly GeneratedExercise[];
  /** Which path produced this workout, so the UI can be honest about it. */
  readonly source: AiProviderId;
  /** Non-fatal notes, e.g. that the AI provider was unreachable. */
  readonly warnings: readonly string[];
}

/* ------------------------------------------------------------ log analysis */

export interface WorkoutLogInput {
  readonly workoutTitle: string;
  readonly scheduledFor: Date;
  readonly status: WorkoutStatus;
  readonly pool: readonly { readonly number: number; readonly name: string }[];
  readonly completedNumbers: readonly number[];
  readonly musclesTrained: readonly MuscleGroup[];
  readonly notes?: string | null;
  readonly perceivedDifficulty?: number | null;
  readonly durationMinutes?: number | null;
}

export interface WorkoutAnalysis {
  /** Short, non-judgemental summary shown on the history page. */
  readonly summary: string;
  readonly musclesTrained: readonly MuscleGroup[];
  readonly suggestions: readonly string[];
  readonly source: AiProviderId;
}
