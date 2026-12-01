/**
 * Local scheduler worker.
 *
 *   npm run worker
 *
 * Runs `runSchedulerTick` on an interval in a long-lived process. This is the
 * development and self-hosted path; serverless deployments point a cron at
 * `/api/cron/tick`, which calls the same function.
 *
 * Both share one implementation on purpose. The tick is idempotent, so running
 * the worker and a cron at the same time is harmless - whichever gets there
 * first does the work and the other finds nothing to do.
 */

import { repositories } from '../src/server/repositories';
import { runSchedulerTick } from '../src/server/services/scheduler';

const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS ?? 60_000);

let running = false;
let stopping = false;

async function tick(): Promise<void> {
  // Overlap guard: a slow tick must not have a second one running behind it.
  if (running) {
    console.warn('[worker] previous tick still running, skipping this interval');
    return;
  }

  running = true;
  const startedAt = Date.now();

  try {
    const repos = await repositories();
    const result = await runSchedulerTick(repos, new Date());

    const parts = [
      `slots=${result.slotsConsidered}`,
      `created=${result.workoutsCreated}`,
      `skipped=${result.workoutsSkipped}`,
      `sent=${result.notifications.sent}`,
      `cancelled=${result.notifications.cancelled}`,
      `in=${Date.now() - startedAt}ms`,
    ];
    console.info(`[worker] tick ${parts.join(' ')}`);

    for (const error of result.errors) console.error(`[worker] ${error}`);
  } catch (error) {
    console.error('[worker] tick failed', error instanceof Error ? error.message : error);
  } finally {
    running = false;
  }
}

function shutdown(signal: string): void {
  if (stopping) return;
  stopping = true;
  console.info(`[worker] ${signal} received, stopping after the current tick`);
  // Give an in-flight tick a moment to finish rather than killing it mid-write.
  const wait = setInterval(() => {
    if (!running) {
      clearInterval(wait);
      process.exit(0);
    }
  }, 100);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

console.info(`[worker] starting, interval ${INTERVAL_MS}ms. Ctrl+C to stop.`);
void tick();
setInterval(() => {
  if (!stopping) void tick();
}, INTERVAL_MS);
