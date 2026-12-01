import { clamp, roundTo } from '@/lib/utils';
import {
  LOWER_BODY_ACTIVITIES,
  type ActivityIntensity,
  type MuscleGroup,
  MUSCLE_GROUP_REGION,
} from '@/types/domain';
import type { RecentActivity } from './types';

/**
 * Recent-cardio influence on strength programming.
 *
 * The rule from the product spec is deliberate: recent hard running does *not*
 * forbid lower-body training. It reduces lower-body volume and shifts emphasis
 * toward upper body, core and moderate hip stability. Nothing here ever
 * produces an empty lower body.
 */

const INTENSITY_WEIGHT: Record<ActivityIntensity, number> = {
  easy: 1,
  moderate: 1.5,
  hard: 2.5,
  race: 3,
};

/** Day-based decay. Cardio older than two days no longer shifts the session. */
const DAY_WEIGHT: readonly number[] = [1, 0.7, 0.4];

/** A typical session length, used to normalise duration into a load factor. */
const REFERENCE_MINUTES = 45;

export interface CardioLoad {
  /** Accumulated lower-body load points from recent cardio. 0 when rested. */
  readonly score: number;
  /** Multiplier applied to lower-body muscle priority (0.4 - 1). */
  readonly lowerBodyDamping: number;
  /** True once the engine should visibly shift emphasis upward. */
  readonly shiftEmphasisUpward: boolean;
  /** True when lower-body set counts should be trimmed by one. */
  readonly reduceLowerBodySets: boolean;
  /** Human-readable reason, reused in the workout's reasoning summary. */
  readonly explanation: string | null;
}

export const NO_CARDIO_LOAD: CardioLoad = {
  score: 0,
  lowerBodyDamping: 1,
  shiftEmphasisUpward: false,
  reduceLowerBodySets: false,
  explanation: null,
};

function wholeDaysAgo(occurredAt: Date, now: Date): number {
  const ms = now.getTime() - occurredAt.getTime();
  if (ms < 0) return -1;
  return Math.floor(ms / 86_400_000);
}

/**
 * Scores how much recent cardio should pull volume away from the legs.
 *
 * Only leg-dominant activities count; a swim or a rowing session leaves the
 * lower body untouched as far as this calculation is concerned.
 */
export function computeCardioLoad(
  activities: readonly RecentActivity[],
  now: Date,
): CardioLoad {
  let score = 0;
  const contributors: string[] = [];

  for (const activity of activities) {
    if (!LOWER_BODY_ACTIVITIES.includes(activity.type)) continue;

    const days = wholeDaysAgo(activity.occurredAt, now);
    const dayWeight = days < 0 ? 0 : (DAY_WEIGHT[days] ?? 0);
    if (dayWeight <= 0) continue;

    const durationFactor = clamp(activity.durationMinutes / REFERENCE_MINUTES, 0.25, 2);
    const contribution = INTENSITY_WEIGHT[activity.intensity] * durationFactor * dayWeight;
    score += contribution;

    if (contribution >= 0.75) {
      const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
      contributors.push(`${activity.intensity} ${activity.type} ${when}`);
    }
  }

  score = roundTo(score, 3);

  if (score <= 0) return NO_CARDIO_LOAD;

  const lowerBodyDamping = roundTo(clamp(1 - score * 0.22, 0.4, 1), 3);
  const shiftEmphasisUpward = score >= 1.75;
  const reduceLowerBodySets = score >= 2.5;

  const explanation =
    contributors.length > 0
      ? `Recent cardio (${contributors.slice(0, 2).join(', ')}) means lower-body volume is dialled back rather than removed.`
      : null;

  return {
    score,
    lowerBodyDamping,
    shiftEmphasisUpward,
    reduceLowerBodySets,
    explanation,
  };
}

/** Applies the cardio damping to a per-muscle priority map. */
export function applyCardioToPriorities(
  priorities: Record<MuscleGroup, number>,
  load: CardioLoad,
): Record<MuscleGroup, number> {
  if (load.score <= 0) return priorities;

  const adjusted = { ...priorities };

  for (const key of Object.keys(adjusted) as MuscleGroup[]) {
    const region = MUSCLE_GROUP_REGION[key];

    if (region === 'lower_body') {
      adjusted[key] = roundTo(adjusted[key] * load.lowerBodyDamping, 4);
      continue;
    }

    if (load.shiftEmphasisUpward && region === 'upper_body') {
      adjusted[key] = roundTo(adjusted[key] * 1.2, 4);
    }
  }

  if (load.shiftEmphasisUpward) {
    // Core and hip stability stay useful after running: they are low-impact and
    // directly support the activity the user is already doing.
    adjusted.core = roundTo(adjusted.core * 1.15, 4);
    adjusted.hip_stability = roundTo(adjusted.hip_stability * 1.1, 4);
  }

  return adjusted;
}

/** Trims lower-body sets after heavy cardio, never below two working sets. */
export function adjustSetsForCardio(
  sets: number,
  primaryMuscles: readonly MuscleGroup[],
  load: CardioLoad,
): number {
  if (!load.reduceLowerBodySets) return sets;
  const isLowerBody = primaryMuscles.some(
    (muscle) => MUSCLE_GROUP_REGION[muscle] === 'lower_body',
  );
  if (!isLowerBody) return sets;
  return Math.max(2, sets - 1);
}
