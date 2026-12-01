import path from 'node:path';
import type { PrismaConfig } from 'prisma';

/**
 * Prisma configuration.
 *
 * Replaces the deprecated `package.json#prisma` block. Note that once a Prisma
 * config file exists, the CLI stops auto-loading `.env`, so this file loads it
 * explicitly - otherwise `prisma migrate dev` would not see `DATABASE_URL`.
 *
 * The seed command runs through `tsx` so that `prisma/seed.ts` can import the
 * application's own TypeScript domain modules rather than duplicating the
 * exercise library.
 */

function loadEnvFile(file: string): void {
  try {
    process.loadEnvFile(path.resolve(process.cwd(), file));
  } catch {
    // Missing file is fine: production supplies real environment variables.
  }
}

loadEnvFile('.env');
loadEnvFile('.env.local');

export default {
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    seed: 'tsx prisma/seed.ts',
  },
} satisfies PrismaConfig;
