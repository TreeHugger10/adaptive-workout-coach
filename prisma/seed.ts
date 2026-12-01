/**
 * Database seed.
 *
 * Writes the exercise library and the demo user into Postgres by driving the
 * same application services the app itself uses, so the seeded history is
 * genuine engine output rather than fixture rows.
 *
 *   npm run db:seed
 *
 * Safe to re-run: the library is upserted and an existing demo user's history
 * is left untouched.
 */

import { PrismaClient } from '@prisma/client';
import { createPrismaRepositories } from '../src/server/repositories/prisma';
import { seedDemoData } from '../src/server/seed/demo';

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Copy .env.example to .env and point it at your Postgres instance.',
    );
  }

  const prisma = new PrismaClient();

  try {
    const repositories = createPrismaRepositories(prisma);
    const result = await seedDemoData(repositories);

    console.info('Seed complete.');
    console.info(`  exercises:        ${result.exerciseCount}`);
    console.info(`  demo user:        ${result.user.email}`);
    console.info(`  workouts logged:  ${result.workoutsLogged}`);
    console.info(`  activities:       ${result.activitiesLogged}`);
    console.info(`  upcoming planned: ${result.upcomingWorkouts}`);
    console.info('');
    console.info('Set ENABLE_DEMO_LOGIN=true and use the demo button on /login.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
