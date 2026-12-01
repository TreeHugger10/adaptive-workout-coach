import { z } from 'zod';
import {
  ACTIVITY_INTENSITIES,
  ACTIVITY_TYPES,
  AI_PROVIDERS,
  CORE_CATEGORIES,
  DIFFICULTIES,
  DISTANCE_UNITS,
  EQUIPMENT_TYPES,
  EXERCISE_CATEGORIES,
  LATERALITIES,
  LOAD_MODES,
  MUSCLE_GROUPS,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_TYPES,
  RUNNER_SUPPORT_LEVELS,
  SESSION_MINUTES,
  THEME_PREFERENCES,
  TRAINING_GOALS,
  WORKOUT_STATUSES,
  WORKOUT_STYLES,
} from '@/types/domain';
import { LOG_OUTCOMES } from '@/lib/workout-engine/logging';
import { RESTRICTION_KINDS } from '@/server/ports/models';
import { isValidTimeZone } from '@/lib/time/zoned';

/**
 * Runtime schemas for the domain vocabulary.
 *
 * Every enum is derived from the tuple in `src/types/domain.ts`, so there is
 * exactly one place to add a muscle group or a piece of equipment. These
 * schemas guard three boundaries: form input, AI output, and rows read back
 * out of the database.
 */

export const muscleGroupSchema = z.enum(MUSCLE_GROUPS);
export const equipmentTypeSchema = z.enum(EQUIPMENT_TYPES);
export const trainingGoalSchema = z.enum(TRAINING_GOALS);
export const workoutStyleSchema = z.enum(WORKOUT_STYLES);
export const workoutStatusSchema = z.enum(WORKOUT_STATUSES);
export const exerciseCategorySchema = z.enum(EXERCISE_CATEGORIES);
export const coreCategorySchema = z.enum(CORE_CATEGORIES);
export const difficultySchema = z.enum(DIFFICULTIES);
export const runnerSupportSchema = z.enum(RUNNER_SUPPORT_LEVELS);
export const lateralitySchema = z.enum(LATERALITIES);
export const loadModeSchema = z.enum(LOAD_MODES);
export const activityTypeSchema = z.enum(ACTIVITY_TYPES);
export const activityIntensitySchema = z.enum(ACTIVITY_INTENSITIES);
export const distanceUnitSchema = z.enum(DISTANCE_UNITS);
export const notificationTypeSchema = z.enum(NOTIFICATION_TYPES);
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);
export const aiProviderSchema = z.enum(AI_PROVIDERS);
export const themePreferenceSchema = z.enum(THEME_PREFERENCES);
export const restrictionKindSchema = z.enum(RESTRICTION_KINDS);
export const logOutcomeSchema = z.enum(LOG_OUTCOMES);

export const weekdaySchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
]);

export const sessionMinutesSchema = z
  .number()
  .int()
  .refine((value) => (SESSION_MINUTES as readonly number[]).includes(value), {
    message: 'Choose one of the offered session lengths.',
  });

export const localTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time such as 16:30.');

export const timeZoneSchema = z
  .string()
  .min(1)
  .refine(isValidTimeZone, { message: 'Unrecognised timezone.' });

export const exerciseSlugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9-]+$/, 'Exercise ids are lowercase, hyphenated slugs.');

export const weekdayListSchema = z.array(weekdaySchema).max(7);

/** Running and cardio detail stored as JSON on the profile. */
export const cardioPatternSchema = z.object({
  runDays: weekdayListSchema.default([]),
  weeklyDistance: z.number().nonnegative().max(1000).nullable().default(null),
  distanceUnit: distanceUnitSchema.default('mi'),
  trainingGoal: z.string().max(500).nullable().default(null),
  recentRaces: z.string().max(1000).nullable().default(null),
  cardioTypes: z.array(activityTypeSchema).max(ACTIVITY_TYPES.length).default([]),
});

export type CardioPatternInput = z.infer<typeof cardioPatternSchema>;

/**
 * Lenient read path for values already in the database.
 *
 * If the exercise library drops a muscle group, an old row should not crash the
 * history page - the unknown value is discarded and the rest is kept. Writes
 * always use the strict schemas above.
 */
export function coerceEnumArray<T extends string>(
  schema: z.ZodType<T>,
  values: readonly unknown[] | null | undefined,
): T[] {
  if (!values) return [];
  const result: T[] = [];
  for (const value of values) {
    const parsed = schema.safeParse(value);
    if (parsed.success) result.push(parsed.data);
  }
  return result;
}

/** Lenient read path for a single value, with a fallback. */
export function coerceEnum<T extends string>(
  schema: z.ZodType<T>,
  value: unknown,
  fallback: T,
): T {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : fallback;
}

/** Lenient read path for a nullable single value. */
export function coerceNullableEnum<T extends string>(
  schema: z.ZodType<T>,
  value: unknown,
): T | null {
  if (value === null || value === undefined) return null;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Turns a Zod error into the field-keyed shape Server Actions return. */
export function toFieldErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || 'form';
    fieldErrors[key] ??= issue.message;
  }
  return fieldErrors;
}
