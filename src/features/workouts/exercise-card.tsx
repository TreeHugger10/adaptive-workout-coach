'use client';

import { Check, Footprints } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  CORE_CATEGORY_LABELS,
  EQUIPMENT_LABELS,
  MUSCLE_GROUP_LABELS,
} from '@/types/domain';
import type { WorkoutExerciseView } from './view';

/**
 * One numbered exercise option.
 *
 * The whole card is the label for its checkbox, so the tap target is the card
 * rather than a 16px box - this is the control someone uses mid-set, on a
 * phone, possibly with one hand. The checked state is carried by the border,
 * the background and a tick mark, never by colour alone.
 */
export function ExerciseCard({
  exercise,
  checked,
  disabled,
  onToggle,
}: {
  exercise: WorkoutExerciseView;
  checked: boolean;
  disabled?: boolean;
  onToggle?: (next: boolean) => void;
}) {
  const interactive = Boolean(onToggle) && !disabled;

  const body = (
    <>
      {/* Number badge - the thing the user logs against. */}
      <span
        className={cn(
          'tabular flex size-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold transition-colors',
          checked
            ? 'bg-success text-success-foreground'
            : 'bg-muted text-muted-foreground',
        )}
        aria-hidden="true"
      >
        {checked ? <Check className="size-5" /> : exercise.number}
      </span>

      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-medium leading-snug">
            <span className="tabular text-muted-foreground">{exercise.number}.</span>{' '}
            {exercise.name}
          </span>
          <span className="tabular text-sm text-muted-foreground">
            {exercise.sets} x {exercise.reps}
          </span>
        </span>

        <span className="block text-xs text-muted-foreground">
          {exercise.primaryMuscles.map((muscle) => MUSCLE_GROUP_LABELS[muscle]).join(' - ')}
          {exercise.equipment.length > 0 ? (
            <>
              {' '}
              <span aria-hidden="true">|</span> {exercise.equipment
                .map((item) => EQUIPMENT_LABELS[item])
                .join(', ')}
            </>
          ) : null}
        </span>

        {exercise.coreCategory || exercise.runnerSupport === 'key' ? (
          <span className="flex flex-wrap gap-1.5 pt-0.5">
            {exercise.coreCategory ? (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-medium uppercase tracking-wide text-muted-foreground">
                Core: {CORE_CATEGORY_LABELS[exercise.coreCategory]}
              </span>
            ) : null}
            {exercise.runnerSupport === 'key' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[0.65rem] font-medium uppercase tracking-wide text-muted-foreground">
                <Footprints className="size-3" aria-hidden="true" />
                Runner support
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
    </>
  );

  if (!interactive) {
    return (
      <div
        className={cn(
          'flex items-start gap-3 rounded-lg border p-3',
          checked ? 'border-success/40 bg-success-muted' : 'border-border bg-card',
        )}
      >
        {body}
      </div>
    );
  }

  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors',
        checked
          ? 'border-success/50 bg-success-muted'
          : 'border-border bg-card hover:border-ring/40',
      )}
    >
      <input
        type="checkbox"
        className="sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onToggle?.(event.currentTarget.checked)}
      />
      <span className="sr-only">
        Mark exercise {exercise.number}, {exercise.name}, as completed
      </span>
      {body}
    </label>
  );
}

/** Read-only variant used by history and the follow-up recap. */
export function ExerciseSummaryRow({ exercise }: { exercise: WorkoutExerciseView }) {
  return (
    <li
      className={cn(
        'flex items-start gap-2.5 py-1.5 text-sm',
        exercise.completed ? 'text-foreground' : 'text-muted-foreground',
      )}
    >
      <span
        className={cn(
          'tabular mt-0.5 flex size-5 shrink-0 items-center justify-center rounded text-[0.7rem] font-semibold',
          exercise.completed ? 'bg-success text-success-foreground' : 'bg-muted',
        )}
        aria-hidden="true"
      >
        {exercise.completed ? <Check className="size-3" /> : exercise.number}
      </span>
      <span className="min-w-0">
        <span className={exercise.completed ? 'font-medium' : undefined}>{exercise.name}</span>
        <span className="tabular text-muted-foreground">
          {' '}
          - {exercise.sets} x {exercise.reps}
        </span>
        <span className="sr-only">
          {exercise.completed ? ' (completed)' : ' (not completed)'}
        </span>
      </span>
    </li>
  );
}
