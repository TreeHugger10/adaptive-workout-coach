import { serverEnv } from '@/lib/env';
import { errorCodeOf, toUserMessage } from '@/lib/errors';
import { analyzeWorkoutLogDeterministically } from '@/lib/workout-engine/analyze';
import { generateWorkoutDeterministically } from '@/lib/workout-engine/generate';
import type {
  GeneratedWorkout,
  WorkoutAnalysis,
  WorkoutGenerationInput,
  WorkoutLogInput,
} from '@/lib/workout-engine/types';
import type { AiProviderId } from '@/types/domain';
import { DeterministicProvider } from './providers/deterministic';
import { DEFAULT_TIMEOUT_MS, type WorkoutAIProvider } from './provider';

/**
 * The coach: provider selection plus fallback.
 *
 * `generateWorkout` never throws because of the AI. If the configured provider
 * is missing, unreachable, slow, or returns something that cannot be repaired,
 * the deterministic engine produces the workout and the reason is attached as a
 * user-facing warning. That is the difference between an app that uses an LLM
 * and an app that depends on one.
 */

const deterministic = new DeterministicProvider();

/** Lazily constructed so the SDKs are not loaded when no key is configured. */
async function createProvider(id: AiProviderId): Promise<WorkoutAIProvider | null> {
  const env = serverEnv();

  if (id === 'anthropic') {
    if (!env.ANTHROPIC_API_KEY) return null;
    const { AnthropicProvider } = await import('./providers/anthropic');
    return new AnthropicProvider({
      apiKey: env.ANTHROPIC_API_KEY,
      model: env.ANTHROPIC_MODEL,
      timeoutMs: DEFAULT_TIMEOUT_MS,
    });
  }

  if (id === 'openai') {
    if (!env.OPENAI_API_KEY) return null;
    const { OpenAIProvider } = await import('./providers/openai');
    return new OpenAIProvider({
      apiKey: env.OPENAI_API_KEY,
      model: env.OPENAI_MODEL,
      timeoutMs: DEFAULT_TIMEOUT_MS,
    });
  }

  return deterministic;
}

export interface CoachOptions {
  /** The user's chosen provider. Falls back to the server default. */
  readonly preferredProvider?: AiProviderId;
  /** Injection seam for tests, so no HTTP is ever needed. */
  readonly providerOverride?: WorkoutAIProvider | null;
}

async function resolveProvider(options: CoachOptions): Promise<WorkoutAIProvider> {
  if (options.providerOverride) return options.providerOverride;

  const env = serverEnv();
  const id = options.preferredProvider ?? env.AI_PROVIDER;
  const provider = await createProvider(id);

  if (!provider || !provider.isAvailable()) return deterministic;
  return provider;
}

/** Which providers this deployment can actually use, for the settings page. */
export function availableProviderIds(): AiProviderId[] {
  const env = serverEnv();
  const ids: AiProviderId[] = ['deterministic'];
  if (env.ANTHROPIC_API_KEY) ids.push('anthropic');
  if (env.OPENAI_API_KEY) ids.push('openai');
  return ids;
}

export async function generateWorkout(
  input: WorkoutGenerationInput,
  options: CoachOptions = {},
): Promise<GeneratedWorkout> {
  const provider = await resolveProvider(options);

  if (provider.id === 'deterministic') {
    return generateWorkoutDeterministically(input);
  }

  try {
    return await provider.generateWorkout(input);
  } catch (error) {
    // Logged server-side only; the user gets the friendly warning below.
    console.warn(
      `[ai] ${provider.id} workout generation failed (${errorCodeOf(error)}), using built-in engine`,
      error instanceof Error ? error.message : error,
    );
    return generateWorkoutDeterministically(input, [toUserMessage(error)]);
  }
}

export async function analyzeWorkoutLog(
  input: WorkoutLogInput,
  options: CoachOptions = {},
): Promise<WorkoutAnalysis> {
  const provider = await resolveProvider(options);

  if (provider.id === 'deterministic') {
    return analyzeWorkoutLogDeterministically(input);
  }

  try {
    return await provider.analyzeWorkoutLog(input);
  } catch (error) {
    console.warn(
      `[ai] ${provider.id} log analysis failed (${errorCodeOf(error)}), using built-in summary`,
      error instanceof Error ? error.message : error,
    );
    return analyzeWorkoutLogDeterministically(input);
  }
}

export { DeterministicProvider };
export type { WorkoutAIProvider } from './provider';
export * from './schemas';
