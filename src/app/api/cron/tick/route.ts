import { NextResponse } from 'next/server';
import { serverEnv } from '@/lib/env';
import { repositories } from '@/server/repositories';
import { runSchedulerTick } from '@/server/services/scheduler';

/**
 * The scheduler endpoint.
 *
 * This is the deterministic, time-based half of the product. Point any cron at
 * it - Vercel Cron, GitHub Actions, systemd timer, Kubernetes CronJob - or run
 * `npm run worker` locally, which calls the same `runSchedulerTick`.
 *
 * It is safe to call as often as you like: the tick is idempotent, so a missed
 * run catches up and a duplicate run does nothing.
 *
 * Auth: a `CRON_SECRET` bearer token. Without one configured the route is
 * refused outside development, so deploying and forgetting to set the secret
 * cannot leave an open endpoint.
 */

export const dynamic = 'force-dynamic';

function authorize(request: Request): { ok: true } | { ok: false; status: number; body: string } {
  const env = serverEnv();

  if (!env.CRON_SECRET) {
    if (env.NODE_ENV === 'development') return { ok: true };
    return {
      ok: false,
      status: 503,
      body: 'CRON_SECRET is not configured on this deployment.',
    };
  }

  const header = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${env.CRON_SECRET}`;

  // Constant-time-ish comparison: equal lengths first, then full scan.
  if (header.length !== expected.length) return { ok: false, status: 401, body: 'Unauthorized' };

  let mismatch = 0;
  for (let index = 0; index < expected.length; index += 1) {
    mismatch |= header.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  if (mismatch !== 0) return { ok: false, status: 401, body: 'Unauthorized' };

  return { ok: true };
}

async function handle(request: Request): Promise<NextResponse> {
  const auth = authorize(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.body }, { status: auth.status });
  }

  try {
    const repos = await repositories();
    const result = await runSchedulerTick(repos, new Date());

    // Errors inside the tick are per-slot and already handled; they are
    // reported so a cron dashboard can surface them without failing the run.
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error('[cron] tick failed', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: 'Scheduler tick failed' }, { status: 500 });
  }
}

/** POST is the real entry point. */
export async function POST(request: Request): Promise<NextResponse> {
  return handle(request);
}

/** GET is accepted too, because several cron providers only issue GETs. */
export async function GET(request: Request): Promise<NextResponse> {
  return handle(request);
}
