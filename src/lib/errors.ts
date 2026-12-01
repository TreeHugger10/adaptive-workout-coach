/**
 * Error taxonomy.
 *
 * Every error that can reach a user is given a stable code and a message that
 * is safe to render. Internal detail (stack traces, provider payloads, SQL)
 * stays in `cause` and is logged server-side only — `toUserMessage` is the one
 * function the UI is allowed to call.
 */

export const ERROR_CODES = [
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'VALIDATION',
  'CONFLICT',
  'AI_UNAVAILABLE',
  'AI_INVALID_OUTPUT',
  'DATABASE',
  'SCHEDULING',
  'NOTIFICATION',
  'INTERNAL',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

const USER_MESSAGES: Record<ErrorCode, string> = {
  UNAUTHORIZED: 'Please sign in to continue.',
  FORBIDDEN: 'You do not have access to that.',
  NOT_FOUND: 'We could not find what you were looking for.',
  VALIDATION: 'Some of those details need a second look.',
  CONFLICT: 'That has already been done.',
  AI_UNAVAILABLE:
    'The AI coach is unreachable right now, so your workout was built with the built-in engine instead.',
  AI_INVALID_OUTPUT:
    'The AI coach returned something unexpected, so your workout was built with the built-in engine instead.',
  DATABASE: 'We had trouble saving that. Please try again.',
  SCHEDULING: 'We could not update your schedule. Please try again.',
  NOTIFICATION: 'We could not send that reminder, but your workout is saved.',
  INTERNAL: 'Something went wrong on our end. Please try again.',
};

export class AppError extends Error {
  readonly code: ErrorCode;
  /** Message intended for end users. Never contains internal detail. */
  readonly userMessage: string;
  /** Field-level problems, keyed by form field name. */
  readonly fieldErrors?: Record<string, string>;

  constructor(
    code: ErrorCode,
    message?: string,
    options?: { cause?: unknown; userMessage?: string; fieldErrors?: Record<string, string> },
  ) {
    super(message ?? code, options?.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.userMessage = options?.userMessage ?? USER_MESSAGES[code];
    if (options?.fieldErrors) this.fieldErrors = options.fieldErrors;
  }
}

export const unauthorized = (message?: string) => new AppError('UNAUTHORIZED', message);
export const forbidden = (message?: string) => new AppError('FORBIDDEN', message);
export const notFound = (message?: string) => new AppError('NOT_FOUND', message);
export const conflict = (message?: string) => new AppError('CONFLICT', message);

export function validationError(
  fieldErrors: Record<string, string>,
  message = 'Validation failed',
): AppError {
  return new AppError('VALIDATION', message, { fieldErrors });
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}

/** Maps anything thrown into a message that is safe to show a user. */
export function toUserMessage(error: unknown): string {
  if (isAppError(error)) return error.userMessage;
  return USER_MESSAGES.INTERNAL;
}

export function errorCodeOf(error: unknown): ErrorCode {
  return isAppError(error) ? error.code : 'INTERNAL';
}

/** Shape returned by every Server Action, so the UI has one thing to handle. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; code: ErrorCode; message: string; fieldErrors?: Record<string, string> };

export function actionOk(): ActionResult<undefined>;
export function actionOk<T>(data: T): ActionResult<T>;
export function actionOk<T>(data?: T): ActionResult<T | undefined> {
  return { ok: true, data };
}

export function actionFailed(error: unknown): ActionResult<never> {
  const base = {
    ok: false as const,
    code: errorCodeOf(error),
    message: toUserMessage(error),
  };
  if (isAppError(error) && error.fieldErrors) {
    return { ...base, fieldErrors: error.fieldErrors };
  }
  return base;
}
