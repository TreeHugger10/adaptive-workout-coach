import { serverEnv } from '@/lib/env';
import { createMemoryRepositories, type MemoryRepositories } from './memory';
import type { Repositories } from '../ports/repository';

/**
 * Driver selection.
 *
 * `DATA_DRIVER=postgres` uses Prisma. Anything else uses the in-process driver,
 * which is the default so that a fresh clone runs with `npm run dev` and no
 * database at all. The Prisma module is imported lazily, so the generated
 * client is only needed when it is actually going to be used.
 *
 * With the memory driver the demo data is seeded on first use. Note that each
 * server process gets its own copy, which is why `memory` is documented as a
 * demo and development driver rather than a deployment target.
 */

/**
 * Cached on `globalThis` rather than in a module variable.
 *
 * Next.js re-evaluates modules on every Fast Refresh, which would hand out a
 * brand-new in-memory store mid-session: the id in an existing session cookie
 * would no longer resolve and the user would be silently signed out on the next
 * edit. The Prisma client is cached the same way, for the same reason.
 */
const globalForData = globalThis as unknown as {
  awcRepositories?: Promise<Repositories>;
};

async function createRepositories(): Promise<Repositories> {
  const env = serverEnv();

  if (env.DATA_DRIVER === 'postgres') {
    const [{ prismaClient }, { createPrismaRepositories }] = await Promise.all([
      import('@/lib/database/client'),
      import('./prisma'),
    ]);
    return createPrismaRepositories(prismaClient());
  }

  const memory = createMemoryRepositories();

  try {
    const { seedDemoData } = await import('../seed/demo');
    const result = await seedDemoData(memory);
    console.info(
      `[data] memory driver ready: ${result.exerciseCount} exercises, ${result.workoutsLogged} logged workouts for ${result.user.email}`,
    );
  } catch (error) {
    // An unseeded app is still a working app - the user can sign up and
    // onboard - so a seeding failure is reported, not fatal.
    console.error(
      '[data] demo seeding failed; the app will start empty',
      error instanceof Error ? error.message : error,
    );
  }

  return memory;
}

/** The application's repositories, memoized per process. */
export async function repositories(): Promise<Repositories> {
  globalForData.awcRepositories ??= createRepositories();
  return globalForData.awcRepositories;
}

/** Test seam: swaps in a fresh set of repositories, or clears the memo. */
export function setRepositoriesForTests(next: Repositories | null): void {
  if (next === null) delete globalForData.awcRepositories;
  else globalForData.awcRepositories = Promise.resolve(next);
}

export { createMemoryRepositories };
export type { MemoryRepositories, Repositories };
