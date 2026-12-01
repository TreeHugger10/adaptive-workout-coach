import { cookies } from 'next/headers';
import { serverEnv } from '@/lib/env';
import { unauthorized } from '@/lib/errors';
import {
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
  createSessionToken,
  shouldRefresh,
  verifySessionToken,
  type SessionPayload,
} from '@/lib/auth/token';
import type { UserRecord } from '../ports/models';
import { repositories } from '../repositories';

/**
 * Server-side session handling.
 *
 * The cookie is HttpOnly (so page scripts cannot read it), SameSite=Lax (so it
 * survives normal navigation but is not sent on cross-site POSTs) and Secure
 * outside development.
 */

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: serverEnv().NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  };
}

export async function startSession(user: UserRecord): Promise<void> {
  const token = await createSessionToken(user.id, user.email);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, cookieOptions());
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, '', { ...cookieOptions(), maxAge: 0 });
}

export async function readSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

/**
 * The signed-in user, or null.
 *
 * The token is only an assertion about who the user *was*: the record is always
 * re-read, so a deleted user cannot keep browsing on an old cookie.
 */
export async function currentUser(): Promise<UserRecord | null> {
  const session = await readSession();
  if (!session) return null;

  const repos = await repositories();
  const user = await repos.users.findById(session.userId);
  if (!user) return null;

  // Sliding expiry: active users are not logged out mid-week.
  if (shouldRefresh(session)) {
    try {
      await startSession(user);
    } catch {
      // Refresh can fail in a render-only context, where cookies are readonly.
      // The existing cookie is still valid, so this is not worth surfacing.
    }
  }

  return user;
}

/** For pages and actions that cannot proceed anonymously. */
export async function requireUser(): Promise<UserRecord> {
  const user = await currentUser();
  if (!user) throw unauthorized();
  return user;
}
