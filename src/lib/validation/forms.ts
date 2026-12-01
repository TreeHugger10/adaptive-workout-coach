import { z } from 'zod';
import {
  activityIntensitySchema,
  activityTypeSchema,
  aiProviderSchema,
  cardioPatternSchema,
  distanceUnitSchema,
  equipmentTypeSchema,
  exerciseSlugSchema,
  localTimeSchema,
  logOutcomeSchema,
  restrictionKindSchema,
  sessionMinutesSchema,
  themePreferenceSchema,
  timeZoneSchema,
  trainingGoalSchema,
  weekdaySchema,
  workoutStyleSchema,
} from './domain';

/**
 * Input schemas for every Server Action.
 *
 * Nothing crosses the client/server boundary without passing through one of
 * these. They are the reason the action handlers contain no defensive checks:
 * by the time a handler runs, its input is known-good and correctly typed.
 */

const trimmedText = (max: number) => z.string().trim().max(max);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address.')
  .max(200);

export const passwordSchema = z
  .string()
  .min(10, 'Use at least 10 characters.')
  .max(200, 'That is longer than we can store.');

export const signUpSchema = z.object({
  email: emailSchema,
  name: trimmedText(100).optional(),
  password: passwordSchema,
  timezone: timeZoneSchema.default('UTC'),
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(200),
});

/* ------------------------------------------------------------- onboarding */

export const onboardingSchema = z.object({
  name: trimmedText(100).optional(),
  timezone: timeZoneSchema,

  equipment: z
    .array(equipmentTypeSchema)
    .min(1, 'Pick at least one option - bodyweight only is fine.')
    .max(20),

  goals: z.array(trainingGoalSchema).min(1, 'Pick at least one goal.').max(11),

  weeklyFrequency: z
    .number()
    .int()
    .min(1, 'Pick at least one day a week.')
    .max(7, 'Seven days a week is the maximum.'),

  workoutDays: z.array(weekdaySchema).max(7).default([]),
  workoutTime: localTimeSchema.default('17:00'),

  sessionMinutes: sessionMinutesSchema,
  workoutStyle: workoutStyleSchema,

  dislikedExercises: z.array(exerciseSlugSchema).max(100).default([]),
  cannotDoExercises: z.array(exerciseSlugSchema).max(100).default([]),
  avoidEquipment: z.array(equipmentTypeSchema).max(20).default([]),
  limitations: trimmedText(1000).default(''),
  substitutions: trimmedText(1000).default(''),

  runs: z.boolean().default(false),
  cardio: cardioPatternSchema.optional(),

  notes: trimmedText(1000).optional(),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;

/* --------------------------------------------------------------- settings */

export const profileSettingsSchema = onboardingSchema
  .omit({ workoutDays: true, workoutTime: true })
  .extend({
    themePreference: themePreferenceSchema.optional(),
    aiProvider: aiProviderSchema.optional(),
  });

export type ProfileSettingsInput = z.infer<typeof profileSettingsSchema>;

/* --------------------------------------------------------------- schedule */

export const scheduleCreateSchema = z.object({
  weekday: weekdaySchema,
  localTime: localTimeSchema,
  enabled: z.boolean().default(true),
});

export const scheduleUpdateSchema = z.object({
  id: z.string().min(1),
  weekday: weekdaySchema.optional(),
  localTime: localTimeSchema.optional(),
  enabled: z.boolean().optional(),
});

export const scheduleDeleteSchema = z.object({ id: z.string().min(1) });

/* --------------------------------------------------------------- activity */

export const activityCreateSchema = z
  .object({
    activityType: activityTypeSchema,
    /** Local date, as produced by an `<input type="date">`. */
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date.'),
    time: localTimeSchema.default('12:00'),
    durationMinutes: z
      .number()
      .int()
      .min(1, 'How long was it?')
      .max(1440, 'That is more than a day.'),
    distanceValue: z.number().positive().max(1000).nullable().default(null),
    distanceUnit: distanceUnitSchema.default('mi'),
    intensity: activityIntensitySchema,
    notes: trimmedText(500).optional(),
  })
  .refine((value) => value.distanceValue === null || value.distanceValue > 0, {
    message: 'Distance must be greater than zero.',
    path: ['distanceValue'],
  });

export type ActivityCreateInput = z.infer<typeof activityCreateSchema>;

export const activityDeleteSchema = z.object({ id: z.string().min(1) });

/* ---------------------------------------------------------------- logging */

export const logWorkoutSchema = z.object({
  workoutId: z.string().min(1),
  outcome: logOutcomeSchema,
  completedNumbers: z.array(z.number().int().min(1).max(30)).max(30).default([]),
  notes: trimmedText(1000).optional(),
  perceivedDifficulty: z.number().int().min(1).max(10).nullable().default(null),
  durationMinutes: z.number().int().min(1).max(600).nullable().default(null),
});

export type LogWorkoutFormInput = z.infer<typeof logWorkoutSchema>;

export const toggleExerciseSchema = z.object({
  workoutId: z.string().min(1),
  orderNumber: z.number().int().min(1).max(30),
  completed: z.boolean(),
});

export const generateWorkoutSchema = z.object({
  /** Optional ISO instant; defaults to now. */
  scheduledFor: z.string().datetime().optional(),
  regenerate: z.boolean().default(false),
});

/* ----------------------------------------------------------- restrictions */

export const restrictionSchema = z.object({
  exerciseId: exerciseSlugSchema.nullable().default(null),
  restrictionText: trimmedText(300).min(1),
  kind: restrictionKindSchema,
});

/* ---------------------------------------------------------- notifications */

export const notificationReadSchema = z.object({ id: z.string().min(1) });

export const themeSchema = z.object({ themePreference: themePreferenceSchema });
