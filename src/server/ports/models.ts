import type {
  ActivityIntensity,
  ActivityType,
  AiProviderId,
  DistanceUnit,
  EquipmentType,
  MuscleGroup,
  NotificationChannel,
  NotificationType,
  ThemePreference,
  TrainingGoal,
  Weekday,
  WorkoutStatus,
  WorkoutStyle,
} from '@/types/domain';
import type { LogOutcome } from '@/lib/workout-engine/logging';

/**
 * Persistence-shaped domain records.
 *
 * These are deliberately *not* Prisma types. Services and the workout engine
 * depend on this module, so swapping the storage driver (Postgres, in-memory)
 * or the ORM never reaches into application code. The Prisma driver maps rows
 * onto these; the in-memory driver stores them directly.
 */

export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly passwordHash: string | null;
  readonly timezone: string;
  readonly isDemo: boolean;
  readonly onboardedAt: Date | null;
  readonly themePreference: ThemePreference;
  readonly aiProvider: AiProviderId;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Running and other cardio detail collected during onboarding. */
export interface CardioPattern {
  readonly runDays: readonly Weekday[];
  readonly weeklyDistance: number | null;
  readonly distanceUnit: DistanceUnit;
  readonly trainingGoal: string | null;
  readonly recentRaces: string | null;
  readonly cardioTypes: readonly ActivityType[];
}

export interface UserProfileRecord {
  readonly userId: string;
  readonly sessionMinutes: number;
  readonly workoutStyle: WorkoutStyle;
  readonly goals: readonly TrainingGoal[];
  readonly weeklyFrequency: number;
  readonly runs: boolean;
  readonly cardioPattern: CardioPattern | null;
  readonly notes: string | null;
}

export interface EquipmentRecord {
  readonly id: string;
  readonly userId: string;
  readonly equipmentType: EquipmentType;
}

export const RESTRICTION_KINDS = [
  'dislike',
  'cannot_do',
  'substitute',
  'limitation',
  'avoid_equipment',
] as const;

export type RestrictionKind = (typeof RESTRICTION_KINDS)[number];

export interface RestrictionRecord {
  readonly id: string;
  readonly userId: string;
  readonly exerciseId: string | null;
  readonly restrictionText: string;
  readonly kind: RestrictionKind;
}

export interface ScheduleRecord {
  readonly id: string;
  readonly userId: string;
  readonly weekday: Weekday;
  /** "HH:MM" in the user's timezone. */
  readonly localTime: string;
  readonly enabled: boolean;
}

export interface WorkoutSessionRecord {
  readonly id: string;
  readonly userId: string;
  readonly scheduledFor: Date;
  readonly generatedAt: Date;
  readonly status: WorkoutStatus;
  readonly title: string;
  readonly reasoningSummary: string;
  readonly focusMuscleGroups: readonly MuscleGroup[];
  readonly targetMin: number;
  readonly targetMax: number;
  readonly source: AiProviderId;
  readonly sessionMinutes: number;
  readonly scheduleId: string | null;
}

export interface WorkoutExerciseRecord {
  readonly id: string;
  readonly workoutSessionId: string;
  readonly exerciseId: string;
  readonly orderNumber: number;
  readonly sets: number;
  readonly reps: string;
  readonly completed: boolean;
  readonly completedAt: Date | null;
}

export interface WorkoutLogRecord {
  readonly id: string;
  readonly workoutSessionId: string;
  readonly completedAt: Date;
  readonly notes: string | null;
  readonly perceivedDifficulty: number | null;
  readonly durationMinutes: number | null;
  readonly outcome: LogOutcome;
  readonly analysisSummary: string | null;
  readonly analysisSource: AiProviderId | null;
}

export interface MuscleCoverageRecord {
  readonly workoutSessionId: string;
  readonly muscleGroup: MuscleGroup;
  readonly coverageValue: number;
}

export interface ActivityRecord {
  readonly id: string;
  readonly userId: string;
  readonly activityType: ActivityType;
  readonly occurredAt: Date;
  readonly durationMinutes: number;
  readonly distanceValue: number | null;
  readonly distanceUnit: DistanceUnit | null;
  readonly intensity: ActivityIntensity;
  readonly notes: string | null;
}

export interface NotificationRecord {
  readonly id: string;
  readonly userId: string;
  readonly type: NotificationType;
  readonly channel: NotificationChannel;
  readonly title: string;
  readonly message: string;
  readonly scheduledFor: Date;
  readonly sentAt: Date | null;
  readonly readAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly workoutSessionId: string | null;
  readonly createdAt: Date;
}

/** A workout session with everything the UI needs in one object. */
export interface WorkoutDetail {
  readonly session: WorkoutSessionRecord;
  readonly exercises: readonly WorkoutExerciseRecord[];
  readonly log: WorkoutLogRecord | null;
  readonly coverage: readonly MuscleCoverageRecord[];
}
