'use server';

import { revalidatePath } from 'next/cache';
import type { ActionResult } from '@/lib/errors';
import { signInSchema, signUpSchema } from '@/lib/validation/forms';
import { endSession, startSession } from '../auth/session';
import { repositories } from '../repositories';
import { signIn, signInAsDemo, signUp } from '../services/auth';
import { needsOnboarding } from '../services/onboarding';
import { parseInput, runAction } from './shared';

/**
 * Authentication actions.
 *
 * Each returns the path to navigate to rather than calling `redirect()`, so a
 * failed attempt can render an inline error on the same form instead of
 * bouncing the user somewhere to find out what went wrong.
 */

export interface AuthSuccess {
  readonly redirectTo: string;
}

export async function signUpAction(input: unknown): Promise<ActionResult<AuthSuccess>> {
  return runAction(async () => {
    const parsed = parseInput(signUpSchema, input);
    const repos = await repositories();

    const user = await signUp(repos, parsed);
    await startSession(user);

    revalidatePath('/', 'layout');
    return { redirectTo: '/onboarding' };
  });
}

export async function signInAction(input: unknown): Promise<ActionResult<AuthSuccess>> {
  return runAction(async () => {
    const parsed = parseInput(signInSchema, input);
    const repos = await repositories();

    const user = await signIn(repos, parsed);
    await startSession(user);

    revalidatePath('/', 'layout');
    return { redirectTo: needsOnboarding(user) ? '/onboarding' : '/dashboard' };
  });
}

export async function demoSignInAction(): Promise<ActionResult<AuthSuccess>> {
  return runAction(async () => {
    const repos = await repositories();
    const user = await signInAsDemo(repos);
    await startSession(user);

    revalidatePath('/', 'layout');
    return { redirectTo: needsOnboarding(user) ? '/onboarding' : '/dashboard' };
  });
}

export async function signOutAction(): Promise<ActionResult<AuthSuccess>> {
  return runAction(async () => {
    await endSession();
    revalidatePath('/', 'layout');
    return { redirectTo: '/login' };
  });
}
