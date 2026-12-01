import { describe, expect, it } from 'vitest';
import { analyzeWorkoutLog, generateWorkout } from '@/lib/ai';
import { AppError } from '@/lib/errors';
import type { WorkoutAIProvider } from '@/lib/ai/provider';
import type {
  GeneratedWorkout,
  WorkoutAnalysis,
  WorkoutGenerationInput,
  WorkoutLogInput,
} from '@/lib/workout-engine/types';
import { buildInput, NOW } from '../helpers/engine';

/**
 * The product promise: the app keeps working when the AI does not.
 *
 * Every failure mode a provider can present is exercised here against the real
 * coach, with the provider injected rather than stubbed over the network.
 */

class FailingProvider implements WorkoutAIProvider {
  readonly id = 'anthropic' as const;
  readonly label = 'Failing provider';

  constructor(private readonly error: unknown) {}

  isAvailable(): boolean {
    return true;
  }

  async generateWorkout(_input: WorkoutGenerationInput): Promise<GeneratedWorkout> {
    throw this.error;
  }

  async analyzeWorkoutLog(_input: WorkoutLogInput): Promise<WorkoutAnalysis> {
    throw this.error;
  }
}

class HangingProvider implements WorkoutAIProvider {
  readonly id = 'openai' as const;
  readonly label = 'Hanging provider';

  isAvailable(): boolean {
    return true;
  }

  async generateWorkout(): Promise<GeneratedWorkout> {
    throw new AppError('AI_UNAVAILABLE', 'timeout of 20000ms exceeded');
  }

  async analyzeWorkoutLog(): Promise<WorkoutAnalysis> {
    throw new AppError('AI_UNAVAILABLE', 'timeout of 20000ms exceeded');
  }
}

const logInput: WorkoutLogInput = {
  workoutTitle: 'Full Body - Posterior Bias',
  scheduledFor: NOW,
  status: 'PARTIAL',
  pool: [
    { number: 1, name: 'Goblet Squat' },
    { number: 2, name: 'Dumbbell Floor Press' },
    { number: 3, name: 'Dead Bug' },
  ],
  completedNumbers: [1, 3],
  musclesTrained: ['quads', 'glutes', 'core'],
  notes: null,
  perceivedDifficulty: 6,
  durationMinutes: 30,
};

describe('generateWorkout fallback', () => {
  it('produces a full workout when the provider is unreachable', async () => {
    const workout = await generateWorkout(buildInput(), {
      providerOverride: new FailingProvider(
        new AppError('AI_UNAVAILABLE', 'connect ECONNREFUSED'),
      ),
    });

    expect(workout.source).toBe('deterministic');
    expect(workout.exercises).toHaveLength(10);
    expect(workout.warnings.join(' ')).toMatch(/unreachable/i);
  });

  it('produces a full workout when the provider times out', async () => {
    const workout = await generateWorkout(buildInput(), {
      providerOverride: new HangingProvider(),
    });

    expect(workout.source).toBe('deterministic');
    expect(workout.exercises.length).toBeGreaterThan(0);
  });

  it('produces a full workout when the provider returns unusable output', async () => {
    const workout = await generateWorkout(buildInput(), {
      providerOverride: new FailingProvider(
        new AppError('AI_INVALID_OUTPUT', 'AI returned 1 usable of 10 exercises'),
      ),
    });

    expect(workout.source).toBe('deterministic');
    expect(workout.warnings.join(' ')).toMatch(/unexpected/i);
  });

  it('survives a provider that throws something that is not an Error', async () => {
    const workout = await generateWorkout(buildInput(), {
      providerOverride: new FailingProvider('kaboom'),
    });

    expect(workout.source).toBe('deterministic');
    expect(workout.exercises.length).toBeGreaterThan(0);
    // An unknown failure must not leak internals into the user-facing warning.
    expect(workout.warnings.join(' ')).not.toMatch(/kaboom/);
  });

  it('never surfaces an internal error message to the user', async () => {
    const workout = await generateWorkout(buildInput(), {
      providerOverride: new FailingProvider(
        // Deliberately shaped like a leaked credential, without using a real
        // provider key prefix that would trip repository secret scanning.
        new Error('Bearer REDACTED-LOOKING-CREDENTIAL-IN-STACK'),
      ),
    });

    expect(workout.warnings.join(' ')).not.toMatch(/CREDENTIAL/);
    expect(workout.warnings.join(' ')).not.toMatch(/Bearer/);
  });

  it('still respects equipment and the core quota on the fallback path', async () => {
    const workout = await generateWorkout(buildInput({ profile: { equipment: ['bodyweight'] } }), {
      providerOverride: new FailingProvider(new AppError('AI_UNAVAILABLE', 'down')),
    });

    for (const exercise of workout.exercises) {
      expect(exercise.equipment).toEqual(['bodyweight']);
    }
    const coreCount = workout.exercises.filter(
      (exercise) => exercise.coreCategory !== null,
    ).length;
    expect(coreCount).toBeGreaterThanOrEqual(2);
  });
});

describe('analyzeWorkoutLog fallback', () => {
  it('falls back to the built-in summary', async () => {
    const analysis = await analyzeWorkoutLog(logInput, {
      providerOverride: new FailingProvider(new AppError('AI_UNAVAILABLE', 'down')),
    });

    expect(analysis.source).toBe('deterministic');
    expect(analysis.summary.length).toBeGreaterThan(0);
    expect(analysis.musclesTrained).toEqual(['quads', 'glutes', 'core']);
  });

  it('keeps the tone non-judgemental for a skipped session', async () => {
    const analysis = await analyzeWorkoutLog(
      { ...logInput, status: 'SKIPPED', completedNumbers: [], musclesTrained: [] },
      { providerOverride: new FailingProvider(new AppError('AI_UNAVAILABLE', 'down')) },
    );

    expect(analysis.summary).toMatch(/skipped/i);
    expect(analysis.summary).not.toMatch(/fail|lazy|excuse|should/i);
    expect(analysis.suggestions.length).toBeGreaterThan(0);
  });
});

describe('deterministic provider selection', () => {
  it('uses the built-in engine when no provider is configured', async () => {
    const workout = await generateWorkout(buildInput(), {
      preferredProvider: 'deterministic',
    });

    expect(workout.source).toBe('deterministic');
    expect(workout.warnings).toEqual([]);
  });

  it('falls back to the built-in engine when a provider has no API key', async () => {
    // No ANTHROPIC_API_KEY is set in the test environment, so asking for
    // Anthropic must degrade rather than throw.
    const workout = await generateWorkout(buildInput(), { preferredProvider: 'anthropic' });

    expect(workout.source).toBe('deterministic');
    expect(workout.exercises.length).toBeGreaterThan(0);
  });
});
