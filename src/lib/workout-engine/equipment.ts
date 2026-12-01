import {
  CARDIO_ONLY_EQUIPMENT,
  type EquipmentType,
  type Exercise,
  type MuscleGroup,
} from '@/types/domain';

/**
 * Equipment compatibility.
 *
 * This runs *before* the AI ever sees a candidate list (see docs/workout-engine.md).
 * A prompt is not a safety mechanism: if the user owns dumbbells and a floor,
 * the model is never given the option of a cable machine in the first place.
 */

/**
 * Equipment that implies other equipment.
 *
 * `full_commercial_gym` is the broad one. `home_gym` deliberately implies
 * nothing: it means wildly different things to different people, so we rely on
 * the specific items they also tick.
 */
const EQUIPMENT_IMPLICATIONS: Partial<Record<EquipmentType, readonly EquipmentType[]>> = {
  full_commercial_gym: [
    'dumbbells',
    'adjustable_dumbbells',
    'barbell',
    'bench',
    'cable_machine',
    'machines',
    'squat_rack',
    'kettlebells',
    'treadmill',
    'stationary_bike',
    'elliptical',
  ],
  adjustable_dumbbells: ['dumbbells'],
};

/**
 * Expands the user's selections into everything they can actually use.
 *
 * `bodyweight` is always included: there is no equipment profile in which the
 * floor is unavailable.
 */
export function expandEquipment(selected: readonly EquipmentType[]): Set<EquipmentType> {
  const available = new Set<EquipmentType>(['bodyweight']);

  for (const item of selected) {
    available.add(item);
    for (const implied of EQUIPMENT_IMPLICATIONS[item] ?? []) {
      available.add(implied);
    }
  }

  return available;
}

/**
 * Effective equipment after removing anything the user asked not to use.
 *
 * Exclusions are applied after expansion, so "full commercial gym, but no
 * machines" behaves the way the user means it.
 */
export function effectiveEquipment(
  selected: readonly EquipmentType[],
  excluded: readonly EquipmentType[] = [],
): Set<EquipmentType> {
  const available = expandEquipment(selected);
  for (const item of excluded) {
    if (item === 'bodyweight') continue; // Never removable.
    available.delete(item);
  }
  return available;
}

/** True when every piece of equipment an exercise requires is available. */
export function isExerciseCompatible(
  exercise: Exercise,
  available: ReadonlySet<EquipmentType>,
): boolean {
  if (!exercise.active) return false;
  return exercise.equipment.every((item) => available.has(item));
}

export interface ExerciseFilterOptions {
  readonly equipment: readonly EquipmentType[];
  readonly excludedEquipment?: readonly EquipmentType[];
  /** Exercise slugs the user dislikes or cannot do. */
  readonly excludedExerciseSlugs?: readonly string[];
  /** Families to drop entirely, e.g. everything in the `deadlift` family. */
  readonly excludedFamilies?: readonly string[];
  /** Muscle groups to avoid loading, derived from stated limitations. */
  readonly excludedMuscleGroups?: readonly MuscleGroup[];
}

/**
 * The single filtering gate used by both the deterministic generator and the
 * AI path. Order is cheapest-check-first; the result keeps library order so
 * generation stays deterministic.
 */
export function filterCompatibleExercises(
  library: readonly Exercise[],
  options: ExerciseFilterOptions,
): Exercise[] {
  const available = effectiveEquipment(options.equipment, options.excludedEquipment ?? []);
  const blockedSlugs = new Set(options.excludedExerciseSlugs ?? []);
  const blockedFamilies = new Set(options.excludedFamilies ?? []);
  const blockedMuscles = new Set(options.excludedMuscleGroups ?? []);

  return library.filter((exercise) => {
    if (blockedSlugs.has(exercise.slug)) return false;
    if (blockedFamilies.has(exercise.family)) return false;
    if (!isExerciseCompatible(exercise, available)) return false;

    if (blockedMuscles.size > 0) {
      const loadsBlockedMuscle = exercise.primaryMuscles.some((muscle) =>
        blockedMuscles.has(muscle),
      );
      if (loadsBlockedMuscle) return false;
    }

    return true;
  });
}

/** Equipment the user has that only affects cardio, never strength selection. */
export function cardioEquipment(selected: readonly EquipmentType[]): EquipmentType[] {
  const available = expandEquipment(selected);
  return CARDIO_ONLY_EQUIPMENT.filter((item) => available.has(item));
}
