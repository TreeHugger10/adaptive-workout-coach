'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[ui] page error', error.message, error.digest);
  }, [error]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">This page did not load</h1>
      <Alert tone="danger">
        Something went wrong fetching your training data. Nothing has been lost.
      </Alert>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
