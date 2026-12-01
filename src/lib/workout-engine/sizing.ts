import { clamp } from '@/lib/utils';
import type { SessionShape } from './types';

/**
 * Session length to session shape.
 *
 * The numbers follow the product spec: short sessions offer fewer options with
 * fewer sets, long sessions offer more. They are defaults, not rules, which is
 * why the engine treats `poolSize` as a target rather than a hard requirement
 * when the compatible candidate list is small.
 */

export interface SessionShapeOptions {
  readonly runnerFocus: boolean;
}

export function sessionShape(
  sessionMinutes: number,
  options: SessionShapeOptions = { runnerFocus: false },
): SessionShape {
  const minutes = clamp(Math.round(sessionMinutes), 10, 180);

  if (minutes <= 20) {
    const poolSize = minutes <= 15 ? 6 : 8;
    return {
      poolSize,
      workingSets: 2,
      targetCompleted: { min: 4, max: 5 },
      coreSlots: 2,
      runnerSlots: options.runnerFocus ? 1 : 0,
    };
  }

  if (minutes <= 45) {
    return {
      poolSize: 10,
      workingSets: minutes <= 30 ? 2 : 3,
      targetCompleted: { min: 5, max: 7 },
      // "Approximately 2-3 core options" for a standard 10-exercise workout.
      coreSlots: minutes <= 30 ? 2 : 3,
      runnerSlots: options.runnerFocus ? 2 : 0,
    };
  }

  return {
    poolSize: minutes >= 75 ? 12 : 11,
    workingSets: 3,
    targetCompleted: { min: 7, max: 9 },
    coreSlots: 3,
    runnerSlots: options.runnerFocus ? 2 : 0,
  };
}

/**
 * Shrinks a shape to what the candidate pool can actually support.
 *
 * A bodyweight-only user with heavy restrictions might not have 10 compatible
 * exercises; offering eight good options beats padding the list with repeats.
 */
export function fitShapeToCandidates(shape: SessionShape, candidateCount: number): SessionShape {
  if (candidateCount >= shape.poolSize) return shape;

  const poolSize = Math.max(1, candidateCount);
  const scale = poolSize / shape.poolSize;

  return {
    poolSize,
    workingSets: shape.workingSets,
    targetCompleted: {
      min: Math.max(1, Math.min(shape.targetCompleted.min, poolSize)),
      max: Math.max(1, Math.min(shape.targetCompleted.max, poolSize)),
    },
    coreSlots: Math.min(shape.coreSlots, Math.max(1, Math.round(shape.coreSlots * scale))),
    runnerSlots: Math.min(shape.runnerSlots, Math.round(shape.runnerSlots * scale)),
  };
}
