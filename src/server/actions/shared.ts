import type { z } from 'zod';
import {
  actionFailed,
  actionOk,
  validationError,
  type ActionResult,
} from '@/lib/errors';
import { toFieldErrors } from '@/lib/validation/domain';
import type { UserRecord } from '../ports/models';
import type { Repositories } from '../ports/repository';
import { requireUser } from '../auth/session';
import { repositories } from '../repositories';

/**
 * Server Action plumbing.
 *
 * Deliberately not a `'use server'` module: those may only export async
 * functions, so the shared helpers live here and the action modules import
 * them.
 *
 * Every action follows the same shape - validate, authenticate, run, catch -
 * which is what lets the UI handle exactly one result type and guarantees that
 * no internal error text ever reaches the browser.
 */

/** Validates input, converting Zod issues into field-keyed messages. */
export function parseInput<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw validationError(toFieldErrors(result.error));
  }
  return result.data;
}

/** Runs an action body, mapping any throw onto a user-safe result. */
export async function runAction<T>(body: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return actionOk(await body());
  } catch (error) {
    // Internal detail is logged here and nowhere else.
    console.error('[action] failed', error instanceof Error ? error.message : error);
    return actionFailed(error);
  }
}

export interface AuthedContext {
  readonly user: UserRecord;
  readonly repositories: Repositories;
}

/** Runs an action body with the signed-in user and the repositories. */
export async function runAuthed<T>(
  body: (context: AuthedContext) => Promise<T>,
): Promise<ActionResult<T>> {
  return runAction(async () => {
    const repos = await repositories();
    const user = await requireUser();
    return body({ user, repositories: repos });
  });
}
