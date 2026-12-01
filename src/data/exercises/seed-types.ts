import type {
  CoreCategory,
  Difficulty,
  Exercise,
  ExerciseCategory,
  EquipmentType,
  Laterality,
  LoadMode,
  MuscleGroup,
  RunnerSupportLevel,
} from '@/types/domain';

/**
 * Authoring shape for the exercise library.
 *
 * Only the fields that actually vary are written per exercise; everything else
 * takes a sensible default in `toExercise`. The library stays readable and
 * reviewable, which matters because it is the main domain data asset.
 */
export interface ExerciseSeed {
  readonly slug: string;
  readonly name: string;
  readonly category: ExerciseCategory;
  /** Interchangeable variants share a family; the engine rotates across families. */
  readonly family: string;
  /** Every listed item is *required* to perform the exercise. */
  readonly equipment: readonly EquipmentType[];
  readonly primaryMuscles: readonly MuscleGroup[];
  readonly secondaryMuscles?: readonly MuscleGroup[];
  readonly laterality?: Laterality;
  readonly loadMode?: LoadMode;
  readonly runnerSupport?: RunnerSupportLevel;
  readonly coreCategory?: CoreCategory;
  readonly difficulty?: Difficulty;
  readonly instructions: string;
  readonly defaultSets?: number;
  readonly defaultReps?: string;
}

const DEFAULT_REPS: Record<LoadMode, string> = {
  reps: '8-12',
  reps_per_side: '8-12 per side',
  time: '30-45 sec',
  time_per_side: '20-30 sec per side',
};

export function toExercise(seed: ExerciseSeed): Exercise {
  const loadMode = seed.loadMode ?? 'reps';

  return {
    id: seed.slug,
    slug: seed.slug,
    name: seed.name,
    category: seed.category,
    family: seed.family,
    equipment: seed.equipment,
    primaryMuscles: seed.primaryMuscles,
    secondaryMuscles: seed.secondaryMuscles ?? [],
    laterality: seed.laterality ?? 'bilateral',
    loadMode,
    runnerSupport: seed.runnerSupport ?? 'none',
    coreCategory: seed.coreCategory ?? null,
    difficulty: seed.difficulty ?? 'beginner',
    instructions: seed.instructions,
    defaultSets: seed.defaultSets ?? 3,
    defaultReps: seed.defaultReps ?? DEFAULT_REPS[loadMode],
    active: true,
  };
}
