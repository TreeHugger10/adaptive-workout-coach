'use client';

import { Plus, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useAction } from '@/components/use-action';
import { generateWorkoutAction } from '@/server/actions/workouts';

/**
 * Builds a workout on demand.
 *
 * Useful on a rest day, after changing equipment, or when the scheduler has not
 * reached a slot yet. Regeneration is offered only when today already has a
 * session, and the service refuses to replace one that has been logged.
 */
export function GenerateWorkoutButton({ hasTodayWorkout }: { hasTodayWorkout: boolean }) {
  const router = useRouter();
  const { run, pending, error } = useAction(generateWorkoutAction);

  const build = () =>
    void run({ regenerate: hasTodayWorkout }, () => router.refresh());

  return (
    <div className="space-y-1.5">
      <Button variant={hasTodayWorkout ? 'outline' : 'primary'} onClick={build} disabled={pending}>
        {hasTodayWorkout ? (
          <RefreshCw className={pending ? 'size-4 animate-spin' : 'size-4'} aria-hidden="true" />
        ) : (
          <Plus className="size-4" aria-hidden="true" />
        )}
        {pending
          ? 'Building...'
          : hasTodayWorkout
            ? 'Rebuild today'
            : 'Build a workout now'}
      </Button>
      {error ? <p className="max-w-xs text-xs text-danger">{error}</p> : null}
    </div>
  );
}
