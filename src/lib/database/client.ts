import { PrismaClient } from '@prisma/client';
import { serverEnv } from '@/lib/env';

/**
 * Prisma client singleton.
 *
 * Next.js hot-reloads modules in development, which would otherwise open a new
 * connection pool on every edit until Postgres refuses them. Caching on
 * `globalThis` is the documented workaround.
 */

const globalForPrisma = globalThis as unknown as { awcPrisma?: PrismaClient };

export function prismaClient(): PrismaClient {
  if (globalForPrisma.awcPrisma) return globalForPrisma.awcPrisma;

  const env = serverEnv();
  const client = new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

  if (env.NODE_ENV !== 'production') globalForPrisma.awcPrisma = client;
  return client;
}
