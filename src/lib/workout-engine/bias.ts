import { roundTo } from '@/lib/utils';
import {
  MUSCLE_GROUPS,
  RUNNER_GOALS,
  type MuscleCoverageScore,
  type MuscleGroup,
  type TrainingGoal,
  type WorkoutStyle,
} from '@/types/domain';
import { applyCardioToPriorities, type CardioLoad } from './cardio';

/**
 * Turns coverage history into "what should this session emphasise?".
 *
 * Priority starts as the inverse of recent coverage, so a neglected group out-
 * ranks a group that was hammered two days ago. Goals, style and recent cardio
 * then nudge it. The result is a plain number per muscle group, which both the
 * deterministic selector and the AI prompt consume.
 */

export type MusclePriorities = Record<MuscleGroup, number>;

/** Goal-driven additive bonuses. */
const GOAL_BONUSES: Partial<Record<TrainingGoal, Partial<Record<MuscleGroup, number>>>> = {
  running_support: {
    calves: 0.25,
    soleus: 0.25,
    tibialis: 0.25,
    glutes: 0.2,
    hip_stability: 0.25,
    core: 0.15,
    hamstrings: 0.1,
  },
  race_5k: {
    calves: 0.3,
    soleus: 0.3,
    tibialis: 0.25,
    glutes: 0.2,
    hip_stability: 0.25,
    core: 0.15,
  },
  race_10k: {
    calves: 0.3,
    soleus: 0.3,
    tibialis: 0.25,
    glutes: 0.2,
    hip_stability: 0.25,
    core: 0.15,
  },
  strength: {
    quads: 0.12,
    hamstrings: 0.12,
    glutes: 0.12,
    chest: 0.12,
    lats: 0.12,
    mid_back: 0.12,
    shoulders: 0.1,
  },
  muscle_gain: {
    chest: 0.12,
    lats: 0.12,
    mid_back: 0.1,
    shoulders: 0.12,
    biceps: 0.12,
    triceps: 0.12,
    quads: 0.12,
    hamstrings: 0.1,
    glutes: 0.1,
  },
  injury_prevention: {
    hip_stability: 0.22,
    core: 0.2,
    tibialis: 0.18,
    soleus: 0.15,
    upper_back: 0.12,
  },
  athletic_performance: {
    glutes: 0.15,
    hip_stability: 0.15,
    core: 0.15,
    hamstrings: 0.12,
  },
  mobility: {
    hip_stability: 0.1,
    upper_back: 0.1,
    core: 0.1,
  },
};

/** Style-driven multipliers, applied after coverage and goals. */
const STYLE_MULTIPLIERS: Partial<Record<WorkoutStyle, Partial<Record<MuscleGroup, number>>>> = {
  runner_support: {
    calves: 1.35,
    soleus: 1.35,
    tibialis: 1.3,
    glutes: 1.2,
    hip_stability: 1.35,
    core: 1.2,
    biceps: 0.8,
    triceps: 0.8,
  },
  strength_focused: {
    quads: 1.15,
    hamstrings: 1.15,
    glutes: 1.15,
    chest: 1.15,
    lats: 1.15,
    mid_back: 1.1,
    biceps: 0.85,
    triceps: 0.85,
  },
  endurance_focused: {
    core: 1.2,
    hip_stability: 1.15,
    calves: 1.1,
    soleus: 1.1,
  },
};

/**
 * Core never drops below this priority.
 *
 * Core training is a standing requirement of the programme, not something that
 * has to win a competition against a neglected muscle group each week.
 */
export const CORE_PRIORITY_FLOOR = 0.5;

export interface BiasOptions {
  readonly coverage: readonly MuscleCoverageScore[];
  readonly goals: readonly TrainingGoal[];
  readonly workoutStyle: WorkoutStyle;
  readonly cardioLoad?: CardioLoad;
  /** Muscle groups excluded by user limitations get zero priority. */
  readonly excludedMuscleGroups?: readonly MuscleGroup[];
}

/** True when any selected goal switches on runner-support programming. */
export function hasRunnerGoal(goals: readonly TrainingGoal[]): boolean {
  return goals.some((goal) => RUNNER_GOALS.includes(goal));
}

export function computeMusclePriorities(options: BiasOptions): MusclePriorities {
  const coverageByGroup = new Map(options.coverage.map((score) => [score.muscleGroup, score]));

  const priorities = Object.fromEntries(
    MUSCLE_GROUPS.map((group) => {
      const score = coverageByGroup.get(group);
      // Inverse coverage: 1.0 for untouched, 0.0 for saturated.
      const base = 1 - (score?.normalized ?? 0);
      return [group, base];
    }),
  ) as MusclePriorities;

  for (const goal of options.goals) {
    const bonuses = GOAL_BONUSES[goal];
    if (!bonuses) continue;
    for (const [group, bonus] of Object.entries(bonuses) as [MuscleGroup, number][]) {
      priorities[group] += bonus;
    }
  }

  const multipliers = STYLE_MULTIPLIERS[options.workoutStyle];
  if (multipliers) {
    for (const [group, factor] of Object.entries(multipliers) as [MuscleGroup, number][]) {
      priorities[group] *= factor;
    }
  }

  let adjusted = priorities;
  if (options.cardioLoad) {
    adjusted = applyCardioToPriorities(adjusted, options.cardioLoad);
  }

  // Core floor is applied last so neither cardio damping nor a style multiplier
  // can push core training out of the programme.
  adjusted.core = Math.max(adjusted.core, CORE_PRIORITY_FLOOR);

  for (const group of options.excludedMuscleGroups ?? []) {
    adjusted[group] = 0;
  }

  for (const group of MUSCLE_GROUPS) {
    adjusted[group] = roundTo(Math.max(0, adjusted[group]), 4);
  }

  return adjusted;
}

/**
 * The groups this session is biased toward, highest first.
 *
 * Used for the workout title, the reasoning summary and the AI prompt.
 */
export function topFocusGroups(
  priorities: MusclePriorities,
  count = 4,
  options: { readonly excludeCore?: boolean } = {},
): MuscleGroup[] {
  const order = new Map(MUSCLE_GROUPS.map((group, index) => [group, index]));

  return MUSCLE_GROUPS.filter((group) => (options.excludeCore ? group !== 'core' : true))
    .filter((group) => priorities[group] > 0)
    .sort((a, b) => {
      const delta = priorities[b] - priorities[a];
      if (delta !== 0) return delta;
      return (order.get(a) ?? 0) - (order.get(b) ?? 0);
    })
    .slice(0, count);
}

/**
 * Priority value an exercise inherits from the muscles it trains.
 *
 * Primary movers count fully; secondary movers count at a third, which keeps a
 * compound lift from outranking a targeted exercise purely by touching more
 * muscles.
 */
export function exercisePriority(
  priorities: MusclePriorities,
  primaryMuscles: readonly MuscleGroup[],
  secondaryMuscles: readonly MuscleGroup[],
): number {
  const primary = primaryMuscles.reduce((total, muscle) => total + priorities[muscle], 0);
  const secondary = secondaryMuscles.reduce((total, muscle) => total + priorities[muscle], 0);

  const primaryCount = Math.max(1, primaryMuscles.length);
  // Average over primary movers, then add a damped secondary contribution.
  return roundTo(primary / primaryCount + secondary * 0.12, 4);
}
