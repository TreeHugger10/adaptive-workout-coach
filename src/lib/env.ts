import { z } from 'zod';

/**
 * Validated environment access.
 *
 * Nothing in the app reads `process.env` directly. Values are parsed once, on
 * first access, so a misconfigured deployment fails with a readable message
 * instead of an undefined-dereference somewhere deep in a request.
 *
 * Secrets are intentionally never logged, never returned to the client and
 * never embedded in a `NEXT_PUBLIC_*` variable.
 */

const Booleanish = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0', ''])])
  .transform((value) => value === true || value === 'true' || value === '1')
  .default(false);

const serverSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  /**
   * `postgres` uses Prisma. `memory` runs the whole app against an in-process
   * repository seeded with demo data, which lets the project be cloned and
   * started with no database at all. See docs/database.md.
   */
  DATA_DRIVER: z.enum(['postgres', 'memory']).default('memory'),

  DATABASE_URL: z.string().url().optional(),

  /** Session cookie signing key. Required outside development. */
  AUTH_SECRET: z.string().min(32).optional(),

  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_MODEL: z.string().min(1).default('claude-sonnet-5-5'),

  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_MODEL: z.string().min(1).default('gpt-4.1-mini'),

  /** Preferred provider. Falls back to the deterministic engine when unset. */
  AI_PROVIDER: z.enum(['anthropic', 'openai', 'deterministic']).default('deterministic'),

  /** Shared secret for the scheduler HTTP endpoint. See docs/scheduling.md. */
  CRON_SECRET: z.string().min(16).optional(),

  /** Enables the one-click demo sign-in button on /login. */
  ENABLE_DEMO_LOGIN: Booleanish,

  EMAIL_FROM: z.string().email().optional(),
  /** Email transport. `console` writes to the server log; no paid service needed. */
  EMAIL_TRANSPORT: z.enum(['console', 'none']).default('console'),

  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
});

export type ServerEnv = z.infer<typeof serverSchema>;

const DEV_FALLBACK_SECRET = 'dev-only-insecure-secret-change-me-32chars';

let cached: ServerEnv | null = null;

function parseEnv(): ServerEnv {
  const parsed = serverSchema.safeParse(process.env);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }

  const env = parsed.data;

  // Zero-setup demo: outside production, with the in-memory driver and no
  // explicit choice, the demo sign-in button is on. That is what makes
  // `npm install && npm run dev` a working app with no configuration. A
  // production deployment must opt in explicitly.
  if (
    process.env.ENABLE_DEMO_LOGIN === undefined &&
    env.NODE_ENV !== 'production' &&
    env.DATA_DRIVER === 'memory'
  ) {
    env.ENABLE_DEMO_LOGIN = true;
  }

  if (env.DATA_DRIVER === 'postgres' && !env.DATABASE_URL) {
    throw new Error('DATA_DRIVER=postgres requires DATABASE_URL to be set.');
  }

  if (env.NODE_ENV === 'production' && !env.AUTH_SECRET) {
    throw new Error('AUTH_SECRET is required in production (use at least 32 characters).');
  }

  if (env.AI_PROVIDER === 'anthropic' && !env.ANTHROPIC_API_KEY && env.NODE_ENV === 'production') {
    throw new Error('AI_PROVIDER=anthropic requires ANTHROPIC_API_KEY.');
  }

  if (env.AI_PROVIDER === 'openai' && !env.OPENAI_API_KEY && env.NODE_ENV === 'production') {
    throw new Error('AI_PROVIDER=openai requires OPENAI_API_KEY.');
  }

  return env;
}

export function serverEnv(): ServerEnv {
  cached ??= parseEnv();
  return cached;
}

/** Signing key for session cookies. Development falls back to a fixed value. */
export function authSecret(): string {
  const env = serverEnv();
  return env.AUTH_SECRET ?? DEV_FALLBACK_SECRET;
}

/** True when an AI provider is actually usable; the UI uses this to set expectations. */
export function aiConfigured(): boolean {
  const env = serverEnv();
  if (env.AI_PROVIDER === 'anthropic') return Boolean(env.ANTHROPIC_API_KEY);
  if (env.AI_PROVIDER === 'openai') return Boolean(env.OPENAI_API_KEY);
  return false;
}

/** Test seam: clears the memoized parse so tests can vary `process.env`. */
export function resetEnvCacheForTests(): void {
  cached = null;
}
