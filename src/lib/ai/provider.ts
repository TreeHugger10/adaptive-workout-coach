import type { AiProviderId } from '@/types/domain';
import type {
  GeneratedWorkout,
  WorkoutAnalysis,
  WorkoutGenerationInput,
  WorkoutLogInput,
} from '@/lib/workout-engine/types';

/**
 * The provider-agnostic AI interface.
 *
 * Adding a provider means implementing this and registering it in
 * `src/lib/ai/index.ts`. Nothing else in the application changes: services call
 * the coach, the coach calls a provider, and the deterministic engine is always
 * available underneath. See docs/ai-providers.md.
 */
export interface WorkoutAIProvider {
  readonly id: AiProviderId;
  readonly label: string;
  /** False when the provider has no credentials, so the coach can skip it. */
  isAvailable(): boolean;
  generateWorkout(input: WorkoutGenerationInput): Promise<GeneratedWorkout>;
  analyzeWorkoutLog(input: WorkoutLogInput): Promise<WorkoutAnalysis>;
}

/** Shared options for the HTTP-backed providers. */
export interface ProviderOptions {
  readonly apiKey: string;
  readonly model: string;
  /** Hard ceiling on a single call, so a hung provider cannot hang a request. */
  readonly timeoutMs?: number;
  readonly maxTokens?: number;
}

export const DEFAULT_TIMEOUT_MS = 20_000;
export const DEFAULT_MAX_TOKENS = 2_000;
