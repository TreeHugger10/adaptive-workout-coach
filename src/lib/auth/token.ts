import { SignJWT, jwtVerify } from 'jose';
import { authSecret } from '@/lib/env';

/**
 * Session tokens.
 *
 * A session is a signed JWT in an HttpOnly cookie: no server-side session table
 * and no extra round trip per request, which keeps auth working identically
 * under both storage drivers.
 *
 * The trade-off is that a token cannot be revoked before it expires, so the
 * lifetime is kept short-ish and rotated on activity. docs/architecture.md
 * records the upgrade path (a sessions table, or Auth.js) if revocation is
 * needed.
 */

export const SESSION_COOKIE = 'awc_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14;
/** Re-issue the cookie once it is this close to expiry. */
export const SESSION_REFRESH_THRESHOLD_SECONDS = 60 * 60 * 24 * 7;

const ISSUER = 'adaptive-workout-coach';
const AUDIENCE = 'adaptive-workout-coach';

export interface SessionPayload {
  readonly userId: string;
  readonly email: string;
  /** Expiry, in seconds since the epoch. */
  readonly expiresAt: number;
}

function secretKey(): Uint8Array {
  return new TextEncoder().encode(authSecret());
}

export async function createSessionToken(
  userId: string,
  email: string,
  now = new Date(),
): Promise<string> {
  const issuedAt = Math.floor(now.getTime() / 1000);

  return new SignJWT({ email })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + SESSION_TTL_SECONDS)
    .sign(secretKey());
}

/** Returns null for any token that is missing, expired, or not ours. */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });

    const userId = payload.sub;
    const email = typeof payload.email === 'string' ? payload.email : null;
    if (!userId || !email || !payload.exp) return null;

    return { userId, email, expiresAt: payload.exp };
  } catch {
    return null;
  }
}

export function shouldRefresh(payload: SessionPayload, now = new Date()): boolean {
  const secondsLeft = payload.expiresAt - Math.floor(now.getTime() / 1000);
  return secondsLeft < SESSION_REFRESH_THRESHOLD_SECONDS;
}
