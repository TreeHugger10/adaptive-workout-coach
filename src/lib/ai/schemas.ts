import { z } from 'zod';
import { exerciseSlugSchema, muscleGroupSchema } from '@/lib/validation/domain';

/**
 * Schemas for AI output.
 *
 * The contract is narrow on purpose. A provider may choose *which* candidate
 * exercises to use, in what order, with what sets and reps, and may write the
 * title and explanation. It may not invent an exercise, name a muscle group for
 * an exercise, or supply anything that becomes a database value unchecked:
 * everything else is hydrated from the exercise library by slug.
 *
 * `name` and `muscleGroups` are accepted because models tend to emit them, and
 * rejecting the response over an extra field would be brittle - but they are
 * discarded rather than trusted.
 */

export const aiExerciseSchema = z.object({
  number: z.number().int().min(1).max(30),
  exerciseId: exerciseSlugSchema,
  /** Accepted and ignored; the library is authoritative. */
  name: z.string().max(120).optional(),
  sets: z.number().int().min(1).max(6),
  reps: z.string().min(1).max(40),
  /** Accepted and ignored; the library is authoritative. */
  muscleGroups: z.array(muscleGroupSchema).max(8).optional(),
  equipment: z.array(z.string().max(40)).max(8).optional(),
});

export const aiWorkoutSchema = z.object({
  title: z.string().min(3).max(120),
  reasoningSummary: z.string().min(10).max(1200),
  focusMuscleGroups: z.array(muscleGroupSchema).max(6).default([]),
  exercises: z.array(aiExerciseSchema).min(1).max(20),
});

export type AiWorkoutPayload = z.infer<typeof aiWorkoutSchema>;

export const aiAnalysisSchema = z.object({
  summary: z.string().min(5).max(800),
  suggestions: z.array(z.string().min(3).max(300)).max(5).default([]),
});

export type AiAnalysisPayload = z.infer<typeof aiAnalysisSchema>;

/**
 * JSON Schema mirrors of the above, for provider-native structured output.
 *
 * Written by hand rather than generated, so the exact dialect each provider
 * expects (notably OpenAI's `strict` mode, which requires `additionalProperties:
 * false` and every property listed as required) stays visible and reviewable.
 */

export const WORKOUT_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'reasoningSummary', 'focusMuscleGroups', 'exercises'],
  properties: {
    title: {
      type: 'string',
      description: 'Short session title, e.g. "Full Body - Back & Hamstrings Bias".',
    },
    reasoningSummary: {
      type: 'string',
      description:
        'One to three plain sentences explaining why this session looks like this. No medical or diagnostic claims.',
    },
    focusMuscleGroups: {
      type: 'array',
      items: { type: 'string' },
      description: 'The muscle groups this session emphasises, from the provided focus list.',
    },
    exercises: {
      type: 'array',
      description: 'The numbered exercise pool, in the order the user should see it.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['number', 'exerciseId', 'sets', 'reps'],
        properties: {
          number: { type: 'integer', description: 'Position in the pool, starting at 1.' },
          exerciseId: {
            type: 'string',
            description: 'MUST be one of the candidate exercise ids supplied in the prompt.',
          },
          sets: { type: 'integer', description: 'Working sets, 1-6.' },
          reps: {
            type: 'string',
            description: 'Reps or time, e.g. "8-12", "30-45 sec", "8-10 per side".',
          },
        },
      },
    },
  },
} as const;

export const ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'suggestions'],
  properties: {
    summary: {
      type: 'string',
      description:
        'One or two sentences describing what the user actually did. Never shame a skipped or partial session.',
    },
    suggestions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to three short, practical notes about the next session.',
    },
  },
} as const;
