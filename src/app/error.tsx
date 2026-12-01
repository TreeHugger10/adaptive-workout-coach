'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';

/**
 * Global error boundary.
 *
 * Shows a friendly message and a retry. The error object is logged, never
 * rendered: Next.js strips server error messages in production, and this makes
 * sure development does not get into the habit of showing them either.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[ui] render error', error.message, error.digest);
  }, [error]);

  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
      <h1 className="text-xl font-semibold tracking-tight">Something went wrong</h1>
      <Alert tone="danger">
        We hit an unexpected problem loading this page. Your training data is safe.
      </Alert>
      <div className="flex gap-3">
        <Button onClick={reset}>Try again</Button>
        <Button variant="outline" onClick={() => window.location.assign('/dashboard')}>
          Back to dashboard
        </Button>
      </div>
      {error.digest ? (
        <p className="text-xs text-muted-foreground">Reference: {error.digest}</p>
      ) : null}
    </main>
  );
}
