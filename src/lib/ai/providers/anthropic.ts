import Anthropic from '@anthropic-ai/sdk';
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
 * Anthropic (Claude) provider.
 *
 * Structured output is obtained with a single forced tool call: the tool's
 * `input_schema` is the response contract, and `tool_choice` makes the model
 * use it, so there is no prose to parse and no JSON-in-markdown to unwrap.
 */
export class AnthropicProvider implements WorkoutAIProvider {
  readonly id = 'anthropic' as const;
  readonly label = 'Anthropic (Claude)';

  private readonly client: Anthropic;
  private readonly model: string;
  private readonly maxTokens: number;

  constructor(private readonly options: ProviderOptions) {
    this.client = new Anthropic({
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

  private async callTool(
    system: string,
    prompt: string,
    tool: { name: string; description: string; schema: object },
  ): Promise<unknown> {
    let response;
    try {
      response = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxTokens,
        system,
        messages: [{ role: 'user', content: prompt }],
        tools: [
          {
            name: tool.name,
            description: tool.description,
            input_schema: tool.schema as Anthropic.Tool['input_schema'],
          },
        ],
        tool_choice: { type: 'tool', name: tool.name },
      });
    } catch (error) {
      throw new AppError('AI_UNAVAILABLE', 'Anthropic request failed', { cause: error });
    }

    const toolUse = response.content.find(
      (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
    );

    if (!toolUse) {
      throw new AppError('AI_INVALID_OUTPUT', 'Anthropic returned no tool call');
    }

    return toolUse.input;
  }

  async generateWorkout(input: WorkoutGenerationInput): Promise<GeneratedWorkout> {
    const selection = selectWorkoutPool(input);

    const raw = await this.callTool(
      WORKOUT_SYSTEM_PROMPT,
      buildWorkoutPrompt({ input, selection }),
      {
        name: 'emit_workout',
        description: 'Return the numbered exercise pool for this session.',
        schema: WORKOUT_JSON_SCHEMA,
      },
    );

    const parsed = aiWorkoutSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError('AI_INVALID_OUTPUT', 'Anthropic output failed schema validation', {
        cause: parsed.error,
      });
    }

    return reconcileAiWorkout(parsed.data, input, selection, this.id);
  }

  async analyzeWorkoutLog(input: WorkoutLogInput): Promise<WorkoutAnalysis> {
    const raw = await this.callTool(ANALYSIS_SYSTEM_PROMPT, buildAnalysisPrompt(input), {
      name: 'emit_analysis',
      description: 'Return a short, non-judgemental summary of the logged session.',
      schema: ANALYSIS_JSON_SCHEMA,
    });

    const parsed = aiAnalysisSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AppError('AI_INVALID_OUTPUT', 'Anthropic analysis failed schema validation', {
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
