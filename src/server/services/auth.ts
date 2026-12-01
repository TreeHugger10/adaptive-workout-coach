import { hashPassword, verifyPassword } from '@/lib/auth/password';
import { serverEnv } from '@/lib/env';
import { AppError, conflict } from '@/lib/errors';
import type { signInSchema, signUpSchema } from '@/lib/validation/forms';
import type { z } from 'zod';
import type { UserRecord } from '../ports/models';
import type { Repositories } from '../ports/repository';

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;

/** Returned for both unknown-email and wrong-password, to avoid enumeration. */
const INVALID_CREDENTIALS = 'Invalid email or password.';

/** Cached throwaway hash, so the timing-equalising path costs one scrypt run. */
let cachedDummyHash: Promise<string> | null = null;

function dummyHash(): Promise<string> {
  cachedDummyHash ??= hashPassword('not-a-real-password');
  return cachedDummyHash;
}

/**
 * Credentials sign-up and sign-in.
 *
 * Deliberately small. The provider-specific parts of auth - which fields are
 * collected, how a password is hashed, what a session looks like - are already
 * isolated, so adding GitHub or Google later means adding an account-linking
 * table and a callback route, not rewriting this.
 */

export async function signUp(
  repositories: Repositories,
  input: SignUpInput,
): Promise<UserRecord> {
  const existing = await repositories.users.findByEmail(input.email);
  if (existing) {
    throw conflict('An account with that email already exists.');
  }

  const passwordHash = await hashPassword(input.password);

  return repositories.users.create({
    email: input.email,
    name: input.name ?? null,
    passwordHash,
    timezone: input.timezone,
    isDemo: false,
  });
}

/**
 * Verifies credentials.
 *
 * The same generic error is returned whether the email is unknown or the
 * password is wrong, so the endpoint cannot be used to enumerate accounts. A
 * hash is computed even for a missing user, to keep the timing similar.
 */
export async function signIn(
  repositories: Repositories,
  input: SignInInput,
): Promise<UserRecord> {
  const user = await repositories.users.findByEmail(input.email);

  if (!user?.passwordHash) {
    // Verify against a dummy hash so a missing account is not measurably
    // faster to reject than a real one with the wrong password.
    await verifyPassword(input.password, await dummyHash());
    throw new AppError('UNAUTHORIZED', 'Unknown user or no password set', {
      userMessage: INVALID_CREDENTIALS,
    });
  }

  const ok = await verifyPassword(input.password, user.passwordHash);
  if (!ok) {
    throw new AppError('UNAUTHORIZED', 'Password mismatch', {
      userMessage: INVALID_CREDENTIALS,
    });
  }

  return user;
}

/**
 * Signs in to the demo account.
 *
 * Only available when `ENABLE_DEMO_LOGIN` is on, so a real deployment cannot
 * accidentally expose a password-less account.
 */
export async function signInAsDemo(repositories: Repositories): Promise<UserRecord> {
  if (!serverEnv().ENABLE_DEMO_LOGIN) {
    throw new AppError('FORBIDDEN', 'Demo login is disabled', {
      userMessage: 'Demo sign-in is not enabled on this deployment.',
    });
  }

  const demo = await repositories.users.findDemoUser();
  if (!demo) {
    throw new AppError('NOT_FOUND', 'No demo user seeded', {
      userMessage: 'No demo data has been seeded yet. Run `npm run db:seed` first.',
    });
  }

  return demo;
}

export function demoLoginEnabled(): boolean {
  return serverEnv().ENABLE_DEMO_LOGIN;
}
