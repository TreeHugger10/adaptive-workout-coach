import { analyzeWorkoutLogDeterministically } from '@/lib/workout-engine/analyze';
import { generateWorkoutDeterministically } from '@/lib/workout-engine/generate';
import type {
  GeneratedWorkout,
  WorkoutAnalysis,
  WorkoutGenerationInput,
  WorkoutLogInput,
} from '@/lib/workout-engine/types';
import type { WorkoutAIProvider } from '../provider';

/**
 * The built-in engine, exposed through the same provider interface.
 *
 * Having the fallback implement `WorkoutAIProvider` means the rest of the app
 * has exactly one code path: there is no "AI mode" and "offline mode", only a
 * list of providers of which this one is always available.
 */
export class DeterministicProvider implements WorkoutAIProvider {
  readonly id = 'deterministic' as const;
  readonly label = 'Built-in engine';

  isAvailable(): boolean {
    return true;
  }

  async generateWorkout(input: WorkoutGenerationInput): Promise<GeneratedWorkout> {
    return generateWorkoutDeterministically(input);
  }

  async analyzeWorkoutLog(input: WorkoutLogInput): Promise<WorkoutAnalysis> {
    return analyzeWorkoutLogDeterministically(input);
  }
}
