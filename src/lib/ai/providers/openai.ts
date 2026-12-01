import OpenAI from 'openai';
import { AppError } from '@/lib/errors';
import { selectWorkoutPool } from '@/lib/workout-engine/select';
import type {
  GeneratedWorkout,
  WorkoutAnalysis,
  WorkoutGenerationInput,
  WorkoutLogInput,
} from '@/lib/workout-engine/types';
import { buildAnalysisPrompt } from '../prompts/analyze-workout';
import { buildWorkoutPrompt } from '../prompts/generate-workout';
import { ANALYSIS_SYSTEM_PROMPT, WORKOUT_SYSTEM_PROMPT } from '../prompts/workout-system';
import { reconcileAiWorkout } from '../reconcile';
import {
  ANALYSIS_JSON_SCHEMA,
  WORKOUT_JSON_SCHEMA,
  aiAnalysisSchema,
  aiWorkoutSchema,
} from '../schemas';
import {
  DEFAULT_MAX_TOKENS,
  DEFAULT_TIMEOUT_MS,
  type ProviderOptions,
  type WorkoutAIProvider,
} from '../provider';

/**
 * OpenAI provider.
 *
 * Uses JSON Schema structured output (`response_format: json_schema` with
 * `strict: true`), which is the equivalent guarantee to Anthropic's forced tool
 * call: the model cannot return prose or a differently-shaped object.
 *
 * Reconciliation afterwards is identical for both providers, which is the point
 * of the abstraction - provider choice changes nothing about what the app
 * considers a valid workout.
 */
export class OpenAIProvider implements WorkoutAIProvider {
  readonly id = 'openai' as const;
  readonly label = 'OpenAI';

  private readonly client: OpenAI;
  private readonly model: string;
  private readonly maxTokens: number;

  constructor(private readonly options: ProviderOptions) {
    this.client = new OpenAI({
      apiKey: options.apiKey,
      timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      maxRetries: 1,
    });
    this.model = options.model;
    this.maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;
  }

  isAvailable(): boolean {
    return this.options.apiKey.length > 0;
  }

  private async callJson(
    system: string,
    prompt: string,
    schema: { name: string; schema: object },
  ): Promise<unknown> {
    let response;
    try {
      response = await this.client.chat.completions.create({
        model: this.model,
        max_completion_tokens: this.maxTokens,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: schema.name,
            strict: true,
            schema: schema.schema as Record<string, unknown>,
          },
        },
      });
    } catch (error) {
      throw new AppError('AI_UNAVAILABLE', 'OpenAI request failed', { cause: error });
    }

    const choice = response.choices[0];

    if (choice?.finish_reason === 'length') {
      throw new AppError('AI_INVALID_OUTPUT', 'OpenAI response was truncated');
    }

    const content = choice?.message?.content;
    if (!content) {
      throw new AppError('AI_INVALID_OUTPUT', 'OpenAI returned an empty response');
    }

    try {
      return JSON.parse(content);
    } catch (error) {
      throw new AppError('AI_INVALID_OUTPUT', 'OpenAI returned invalid JSON', { cause: error });
    }
  }

  async generateWorkout(input: WorkoutGenerationInput): Promise<GeneratedWorkout> {
    const selection = selectWorkoutPool(input);

    const raw = await this.callJson(
      WORKOUT_SYSTEM_PROMPT,
      buildWorkoutPrompt({ input, selection }),
      { name: 'workout', schema: WORKOUT_JSON_SCHEMA },
    );

    const parsed = aiWorkoutSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError('AI_INVALID_OUTPUT', 'OpenAI output failed schema validation', {
        cause: parsed.error,
      });
    }

    return reconcileAiWorkout(parsed.data, input, selection, this.id);
  }

  async analyzeWorkoutLog(input: WorkoutLogInput): Promise<WorkoutAnalysis> {
    const raw = await this.callJson(ANALYSIS_SYSTEM_PROMPT, buildAnalysisPrompt(input), {
      name: 'analysis',
      schema: ANALYSIS_JSON_SCHEMA,
    });

    const parsed = aiAnalysisSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError('AI_INVALID_OUTPUT', 'OpenAI analysis failed schema validation', {
        cause: parsed.error,
      });
    }

    return {
      summary: parsed.data.summary.trim(),
      musclesTrained: input.musclesTrained,
      suggestions: parsed.data.suggestions,
      source: this.id,
    };
  }
}
