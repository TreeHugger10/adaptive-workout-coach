import type { Exercise } from '@/types/domain';
import { CORE_EXERCISES } from './core-and-carries';
import { LOWER_BODY_EXERCISES } from './lower-body';
import { toExercise, type ExerciseSeed } from './seed-types';
import { UPPER_BODY_EXERCISES } from './upper-body';

const SEEDS: readonly ExerciseSeed[] = [
  ...LOWER_BODY_EXERCISES,
  ...UPPER_BODY_EXERCISES,
  ...CORE_EXERCISES,
];

function assertUniqueSlugs(seeds: readonly ExerciseSeed[]): void {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const seed of seeds) {
    if (seen.has(seed.slug)) duplicates.push(seed.slug);
    seen.add(seed.slug);
  }
  if (duplicates.length > 0) {
    throw new Error(`Duplicate exercise slugs in library: ${duplicates.join(', ')}`);
  }
}

assertUniqueSlugs(SEEDS);

/**
 * The canonical exercise library.
 *
 * This is the source of truth that `prisma/seed.ts` writes into the database and
 * that the in-memory driver serves directly. The workout engine never hardcodes
 * exercises; it always receives candidates filtered from this library.
 */
export const EXERCISE_LIBRARY: readonly Exercise[] = SEEDS.map(toExercise);

export const EXERCISES_BY_SLUG: ReadonlyMap<string, Exercise> = new Map(
  EXERCISE_LIBRARY.map((exercise) => [exercise.slug, exercise]),
);

export function findExercise(slug: string): Exercise | undefined {
  return EXERCISES_BY_SLUG.get(slug);
}

/** Throws when the slug is unknown; used where a missing exercise is a bug. */
export function requireExercise(slug: string): Exercise {
  const exercise = EXERCISES_BY_SLUG.get(slug);
  if (!exercise) throw new Error(`Unknown exercise slug: ${slug}`);
  return exercise;
}

export { LOWER_BODY_EXERCISES, UPPER_BODY_EXERCISES, CORE_EXERCISES };
export type { ExerciseSeed };
