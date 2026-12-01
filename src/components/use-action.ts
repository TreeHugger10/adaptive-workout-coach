'use client';

import { useCallback, useState, useTransition } from 'react';
import type { ActionResult } from '@/lib/errors';

/**
 * Client-side glue for Server Actions.
 *
 * Every action returns the same `ActionResult`, so one hook can own pending
 * state, the top-level message and per-field errors. Pages get to stay
 * declarative, and no form reinvents "what do I show while this is saving?".
 */

export interface UseActionState<T> {
  readonly pending: boolean;
  readonly error: string | null;
  readonly fieldErrors: Record<string, string>;
  readonly data: T | null;
}

export interface UseActionResult<I, T> extends UseActionState<T> {
  run: (input: I, onSuccess?: (data: T) => void) => Promise<ActionResult<T>>;
  reset: () => void;
}

export function useAction<I, T>(
  action: (input: I) => Promise<ActionResult<T>>,
): UseActionResult<I, T> {
  const [isTransitioning, startTransition] = useTransition();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [data, setData] = useState<T | null>(null);

  const reset = useCallback(() => {
    setError(null);
    setFieldErrors({});
    setData(null);
  }, []);

  const run = useCallback(
    async (input: I, onSuccess?: (value: T) => void) => {
      setSubmitting(true);
      setError(null);
      setFieldErrors({});

      let result: ActionResult<T>;
      try {
        result = await action(input);
      } catch (thrown) {
        // A thrown action means the request itself failed (offline, deploy mid
        // flight). The user gets a generic, actionable message.
        console.error('[action] transport failure', thrown);
        result = {
          ok: false,
          code: 'INTERNAL',
          message: 'We could not reach the server. Check your connection and try again.',
        };
      }

      if (result.ok) {
        setData(result.data);
        // Wrapped so any router navigation or refresh the caller triggers is
        // still reflected in `pending`.
        startTransition(() => onSuccess?.(result.data));
      } else {
        setError(result.message);
        setFieldErrors(result.fieldErrors ?? {});
      }

      setSubmitting(false);
      return result;
    },
    [action],
  );

  return {
    run,
    reset,
    pending: submitting || isTransitioning,
    error,
    fieldErrors,
    data,
  };
}
