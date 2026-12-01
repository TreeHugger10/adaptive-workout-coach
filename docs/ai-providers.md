# AI providers

## The contract

```ts
interface WorkoutAIProvider {
  readonly id: AiProviderId;
  readonly label: string;
  isAvailable(): boolean;
  generateWorkout(input: WorkoutGenerationInput): Promise<GeneratedWorkout>;
  analyzeWorkoutLog(input: WorkoutLogInput): Promise<WorkoutAnalysis>;
}
```

Three implementations ship: `AnthropicProvider`, `OpenAIProvider` and `DeterministicProvider`.

The fallback implements the same interface deliberately. There is no "AI mode" and "offline mode"
in the rest of the codebase — only a list of providers, one of which is always available.

## What the model is and is not allowed to do

| Allowed                              | Not allowed                                     |
| ------------------------------------ | ----------------------------------------------- |
| Choose which candidates to use       | Invent an exercise                              |
| Order the pool                       | Choose an exercise the user lacks equipment for |
| Set sets and reps (clamped 1–6 sets) | Decide what muscles an exercise trains          |
| Write the title and explanation      | Write any value into the database unchecked     |
| Name the focus muscle groups         | Skip the core quota                             |

Display fields — name, muscle groups, equipment, core category, runner-support level — are always
rehydrated from the exercise library by slug. The model's versions are parsed (models emit them
anyway) and discarded.

## Structured output

Both providers use a native structured-output mechanism rather than asking for JSON in prose.

**Anthropic** — a single forced tool call. The tool's `input_schema` _is_ the response contract
and `tool_choice: { type: 'tool', name: 'emit_workout' }` makes the model use it, so there is no
markdown fence to unwrap.

**OpenAI** — `response_format: { type: 'json_schema', json_schema: { strict: true, ... } }`, the
equivalent guarantee. Strict mode requires `additionalProperties: false` and every property
listed as required, which is why the JSON Schemas in `src/lib/ai/schemas.ts` are hand-written
rather than generated: the dialect each provider expects stays visible and reviewable.

Both responses are then parsed with Zod (`aiWorkoutSchema`), which is the actual type boundary.

## Reconciliation

`src/lib/ai/reconcile.ts` is the gate that makes the AI layer safe to depend on. A response is a
**proposal**, accepted only after:

1. Every `exerciseId` resolves to a candidate the user can perform. Anything else is dropped.
   Below 60% resolvable, the whole response is rejected.
2. Duplicate exercises and duplicate movement families are removed.
3. The pool is topped up to the requested size, or trimmed down to it, from the engine's own
   ordered selection.
4. The core quota is enforced — if the model skimped, the lowest-priority non-core slot is
   swapped for the engine's best core pick, in place.
5. Sets are clamped; every display field is rehydrated from the library; numbering is rewritten
   to 1..n.

Repairs are reported as user-facing warnings ("2 AI-suggested exercises were not available to
you and were replaced"), not swallowed.

`tests/unit/ai-reconcile.test.ts` is the most adversarial file in the suite: hallucinated ids, a
real-but-unavailable exercise, duplicate families, a pool with no core work, over-long and
over-short pools, and a SQL-injection-shaped id.

## Failure handling

`generateWorkout` in `src/lib/ai/index.ts` never throws because of the AI. Missing key,
unreachable provider, timeout (20s), malformed output, irreparable output — all fall through to
the deterministic engine, with the reason attached as a warning.

Internal detail is logged server-side only. `tests/integration/ai-fallback.test.ts` asserts that
a provider error containing something that looks like an API key never reaches the user-facing
warning.

## Prompts

Versioned constants in `src/lib/ai/prompts/`, not strings assembled inside route handlers, so
prompt changes show up in review as diffs.

- `workout-system.ts` — the system prompts and `PROMPT_VERSION`
- `generate-workout.ts` — builds the user turn: session shape, coverage table, recent sessions
  (including what was offered and declined), recent cardio, restrictions, and the candidate list
- `analyze-workout.ts` — the post-session summary turn

Both system prompts carry the product's safety rules explicitly: never claim a muscle weakness
caused pain, never diagnose, never present coverage figures as clinical scoring, never shame a
skipped session.

## Adding a provider

1. Implement `WorkoutAIProvider` in `src/lib/ai/providers/`.
2. Call `selectWorkoutPool(input)` first to get the engine's analysis, pass it to
   `buildWorkoutPrompt`, and finish with `reconcileAiWorkout`.
3. Register it in `createProvider` in `src/lib/ai/index.ts`.
4. Add its id to `AI_PROVIDERS` in `src/types/domain.ts` and its key to `src/lib/env.ts`.

Nothing else changes — the services, the UI and the settings page read from those two lists.

## Model configuration

`ANTHROPIC_MODEL` defaults to `claude-sonnet-5-5`; `OPENAI_MODEL` to `gpt-4.1-mini`. Both are
environment variables because model names change faster than application code.
