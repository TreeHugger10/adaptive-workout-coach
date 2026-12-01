import { NextResponse } from 'next/server';
import { aiConfigured, serverEnv } from '@/lib/env';
import { repositories } from '@/server/repositories';

/**
 * Liveness and configuration check.
 *
 * Deliberately says *whether* things are configured, never what they are
 * configured to - no keys, no connection strings, no user counts.
 */

export const dynamic = 'force-dynamic';

export async function GET(): Promise<NextResponse> {
  const env = serverEnv();

  try {
    const repos = await repositories();
    const exercises = await repos.exercises.listActive();

    return NextResponse.json({
      status: 'ok',
      dataDriver: repos.driver,
      exerciseLibrarySize: exercises.length,
      aiProvider: env.AI_PROVIDER,
      aiConfigured: aiConfigured(),
      schedulerSecretConfigured: Boolean(env.CRON_SECRET),
      demoLoginEnabled: env.ENABLE_DEMO_LOGIN,
    });
  } catch (error) {
    console.error('[health] check failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ status: 'error' }, { status: 503 });
  }
}
