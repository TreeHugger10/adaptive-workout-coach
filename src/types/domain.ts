/**
 * Domain vocabulary for Adaptive Workout Coach.
 *
 * Every enumerable concept is declared once, as a readonly tuple, and both the
 * TypeScript union and the runtime Zod enum are derived from it (see
 * `src/lib/validation`). That keeps the database, the workout engine, the AI
 * output schemas and the UI from drifting apart.
 */

/* ------------------------------------------------------------------ muscles */

export const MUSCLE_GROUPS = [
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'soleus',
  'tibialis',
  'chest',
  'upper_back',
  'mid_back',
  'lats',
  'shoulders',
  'biceps',
  'triceps',
  'core',
  'hip_stability',
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const MUSCLE_GROUP_LABELS: Record<MuscleGroup, string> = {
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  glutes: 'Glutes',
  calves: 'Calves',
  soleus: 'Soleus',
  tibialis: 'Tibialis / ankle',
  chest: 'Chest',
  upper_back: 'Upper back',
  mid_back: 'Mid back',
  lats: 'Lats',
  shoulders: 'Shoulders',
  biceps: 'Biceps',
  triceps: 'Triceps',
  core: 'Core',
  hip_stability: 'Hip stability',
};

/** Coarse regions, used for session balance and for the muscle-balance UI. */
export const MUSCLE_REGIONS = ['lower_body', 'upper_body', 'core_stability'] as const;
export type MuscleRegion = (typeof MUSCLE_REGIONS)[number];

export const MUSCLE_REGION_LABELS: Record<MuscleRegion, string> = {
  lower_body: 'Lower body',
  upper_body: 'Upper body',
  core_stability: 'Core & stability',
};

export const MUSCLE_GROUP_REGION: Record<MuscleGroup, MuscleRegion> = {
  quads: 'lower_body',
  hamstrings: 'lower_body',
  glutes: 'lower_body',
  calves: 'lower_body',
  soleus: 'lower_body',
  tibialis: 'lower_body',
  chest: 'upper_body',
  upper_back: 'upper_body',
  mid_back: 'upper_body',
  lats: 'upper_body',
  shoulders: 'upper_body',
  biceps: 'upper_body',
  triceps: 'upper_body',
  core: 'core_stability',
  hip_stability: 'core_stability',
};

/* ---------------------------------------------------------------- equipment */

export const EQUIPMENT_TYPES = [
  'bodyweight',
  'dumbbells',
  'adjustable_dumbbells',
  'resistance_bands',
  'bench',
  'cable_machine',
  'machines',
  'barbell',
  'squat_rack',
  'kettlebells',
  'treadmill',
  'stationary_bike',
  'elliptical',
  'full_commercial_gym',
  'home_gym',
  'other',
] as const;

export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const EQUIPMENT_LABELS: Record<EquipmentType, string> = {
  bodyweight: 'Bodyweight only',
  dumbbells: 'Dumbbells',
  adjustable_dumbbells: 'Adjustable dumbbells',
  resistance_bands: 'Resistance bands',
  bench: 'Bench',
  cable_machine: 'Cable machine',
  machines: 'Weight machines',
  barbell: 'Barbell',
  squat_rack: 'Squat rack',
  kettlebells: 'Kettlebells',
  treadmill: 'Treadmill',
  stationary_bike: 'Stationary bike',
  elliptical: 'Elliptical',
  full_commercial_gym: 'Full commercial gym',
  home_gym: 'Home gym',
  other: 'Other',
};

/** Equipment that only matters for cardio, never for strength selection. */
export const CARDIO_ONLY_EQUIPMENT: readonly EquipmentType[] = [
  'treadmill',
  'stationary_bike',
  'elliptical',
] as const;

/* -------------------------------------------------------------------- goals */

export const TRAINING_GOALS = [
  'general_fitness',
  'strength',
  'muscle_gain',
  'running_support',
  'race_5k',
  'race_10k',
  'mobility',
  'injury_prevention',
  'consistency',
  'athletic_performance',
  'other',
] as const;

export type TrainingGoal = (typeof TRAINING_GOALS)[number];

export const TRAINING_GOAL_LABELS: Record<TrainingGoal, string> = {
  general_fitness: 'General fitness',
  strength: 'Strength',
  muscle_gain: 'Muscle gain',
  running_support: 'Running support',
  race_5k: '5K training support',
  race_10k: '10K training support',
  mobility: 'Mobility',
  injury_prevention: 'Injury-prevention support',
  consistency: 'Consistency',
  athletic_performance: 'Athletic performance',
  other: 'Other',
};

/** Goals that switch on the runner-support quota in the workout engine. */
export const RUNNER_GOALS: readonly TrainingGoal[] = [
  'running_support',
  'race_5k',
  'race_10k',
] as const;

/* ------------------------------------------------------------ workout style */

export const WORKOUT_STYLES = [
  'flexible_pool',
  'traditional_routine',
  'full_body',
  'upper_lower',
  'strength_focused',
  'endurance_focused',
  'mixed',
  'runner_support',
] as const;

export type WorkoutStyle = (typeof WORKOUT_STYLES)[number];

export const WORKOUT_STYLE_LABELS: Record<WorkoutStyle, string> = {
  flexible_pool: 'Flexible exercise pool',
  traditional_routine: 'Traditional routine',
  full_body: 'Full body',
  upper_lower: 'Upper / lower split',
  strength_focused: 'Strength focused',
  endurance_focused: 'Endurance focused',
  mixed: 'Mixed',
  runner_support: 'Runner-support focused',
};

export const DEFAULT_WORKOUT_STYLE: WorkoutStyle = 'flexible_pool';

/* ----------------------------------------------------------------- sessions */

export const SESSION_MINUTES = [15, 20, 30, 45, 60, 75] as const;
export type SessionMinutes = (typeof SESSION_MINUTES)[number];
export const DEFAULT_SESSION_MINUTES: SessionMinutes = 45;

export const WORKOUT_STATUSES = ['PLANNED', 'COMPLETED', 'PARTIAL', 'SKIPPED'] as const;
export type WorkoutStatus = (typeof WORKOUT_STATUSES)[number];

export const WORKOUT_STATUS_LABELS: Record<WorkoutStatus, string> = {
  PLANNED: 'Planned',
  COMPLETED: 'Completed',
  PARTIAL: 'Partial',
  SKIPPED: 'Skipped',
};

/* ---------------------------------------------------------------- exercises */

export const EXERCISE_CATEGORIES = [
  'squat',
  'hinge',
  'lunge',
  'horizontal_push',
  'vertical_push',
  'horizontal_pull',
  'vertical_pull',
  'core',
  'calf_ankle',
  'hip_stability',
  'carry',
  'arm_isolation',
  'shoulder_isolation',
  'balance',
] as const;

export type ExerciseCategory = (typeof EXERCISE_CATEGORIES)[number];

export const EXERCISE_CATEGORY_LABELS: Record<ExerciseCategory, string> = {
  squat: 'Squat',
  hinge: 'Hinge',
  lunge: 'Lunge / split stance',
  horizontal_push: 'Horizontal push',
  vertical_push: 'Vertical push',
  horizontal_pull: 'Horizontal pull',
  vertical_pull: 'Vertical pull',
  core: 'Core',
  calf_ankle: 'Calf / ankle',
  hip_stability: 'Hip stability',
  carry: 'Carry',
  arm_isolation: 'Arm isolation',
  shoulder_isolation: 'Shoulder isolation',
  balance: 'Balance',
};

export const CORE_CATEGORIES = [
  'anti_extension',
  'anti_rotation',
  'lateral_stability',
  'trunk_flexion',
  'carry_bracing',
] as const;

export type CoreCategory = (typeof CORE_CATEGORIES)[number];

export const CORE_CATEGORY_LABELS: Record<CoreCategory, string> = {
  anti_extension: 'Anti-extension',
  anti_rotation: 'Anti-rotation',
  lateral_stability: 'Lateral stability',
  trunk_flexion: 'Trunk flexion',
  carry_bracing: 'Carry / bracing',
};

export const DIFFICULTIES = ['beginner', 'intermediate', 'advanced'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** How relevant an exercise is to the runner-support categories in the spec. */
export const RUNNER_SUPPORT_LEVELS = ['none', 'supporting', 'key'] as const;
export type RunnerSupportLevel = (typeof RUNNER_SUPPORT_LEVELS)[number];

export const LATERALITIES = ['bilateral', 'unilateral'] as const;
export type Laterality = (typeof LATERALITIES)[number];

/** How a prescription is expressed. Holds and carries are time-based. */
export const LOAD_MODES = ['reps', 'time', 'reps_per_side', 'time_per_side'] as const;
export type LoadMode = (typeof LOAD_MODES)[number];

export interface Exercise {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly category: ExerciseCategory;
  /** Family id: interchangeable variants share one family, which drives rotation. */
  readonly family: string;
  readonly equipment: readonly EquipmentType[];
  readonly primaryMuscles: readonly MuscleGroup[];
  readonly secondaryMuscles: readonly MuscleGroup[];
  readonly laterality: Laterality;
  readonly loadMode: LoadMode;
  readonly runnerSupport: RunnerSupportLevel;
  readonly coreCategory: CoreCategory | null;
  readonly difficulty: Difficulty;
  readonly instructions: string;
  readonly defaultSets: number;
  readonly defaultReps: string;
  readonly active: boolean;
}

/* --------------------------------------------------------------- activities */

export const ACTIVITY_TYPES = [
  'run',
  'walk',
  'cycling',
  'skating',
  'swimming',
  'rowing',
  'hike',
  'elliptical',
  'other',
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  run: 'Run',
  walk: 'Walk',
  cycling: 'Cycling',
  skating: 'Skating',
  swimming: 'Swimming',
  rowing: 'Rowing',
  hike: 'Hike',
  elliptical: 'Elliptical',
  other: 'Other cardio',
};

export const ACTIVITY_INTENSITIES = ['easy', 'moderate', 'hard', 'race'] as const;
export type ActivityIntensity = (typeof ACTIVITY_INTENSITIES)[number];

export const ACTIVITY_INTENSITY_LABELS: Record<ActivityIntensity, string> = {
  easy: 'Easy',
  moderate: 'Moderate',
  hard: 'Hard',
  race: 'Race',
};

export const DISTANCE_UNITS = ['mi', 'km'] as const;
export type DistanceUnit = (typeof DISTANCE_UNITS)[number];

/** Activity types whose load lands mainly on the legs. */
export const LOWER_BODY_ACTIVITIES: readonly ActivityType[] = [
  'run',
  'walk',
  'hike',
  'cycling',
  'skating',
  'elliptical',
] as const;

/* ------------------------------------------------------------ notifications */

export const NOTIFICATION_TYPES = [
  'WORKOUT_REMINDER',
  'WORKOUT_FOLLOW_UP',
  'COACH_NOTE',
  'SYSTEM',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  WORKOUT_REMINDER: 'Workout reminder',
  WORKOUT_FOLLOW_UP: 'Follow-up check-in',
  COACH_NOTE: 'Coach note',
  SYSTEM: 'System',
};

export const NOTIFICATION_CHANNELS = ['IN_APP', 'EMAIL', 'PUSH', 'SMS'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

/* --------------------------------------------------------------- scheduling */

/** 0 = Sunday through 6 = Saturday, matching `Date#getDay`. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  0: 'Sunday',
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

export const WEEKDAY_SHORT: Record<Weekday, string> = {
  0: 'Sun',
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

/* ---------------------------------------------------------- muscle coverage */

export const COVERAGE_LEVELS = ['not_recent', 'low', 'moderate', 'high'] as const;
export type CoverageLevel = (typeof COVERAGE_LEVELS)[number];

export const COVERAGE_LEVEL_LABELS: Record<CoverageLevel, string> = {
  not_recent: 'Not trained recently',
  low: 'Recently low',
  moderate: 'Recently moderate',
  high: 'Recently high',
};

export interface MuscleCoverageScore {
  readonly muscleGroup: MuscleGroup;
  /** Raw decayed points. Unbounded above; 0 means nothing inside the window. */
  readonly score: number;
  /** `score` mapped onto 0..1 against the saturation target. */
  readonly normalized: number;
  readonly level: CoverageLevel;
  readonly daysSinceLastTrained: number | null;
}

/* ------------------------------------------------------------- AI providers */

export const AI_PROVIDERS = ['anthropic', 'openai', 'deterministic'] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  anthropic: 'Anthropic (Claude)',
  openai: 'OpenAI',
  deterministic: 'Built-in engine (no API key needed)',
};

/* ----------------------------------------------------------- theme settings */

export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
