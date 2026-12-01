'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { useAction } from '@/components/use-action';
import { LOG_OUTCOME_LABELS, type LogOutcome } from '@/lib/workout-engine/logging';
import { logWorkoutAction, toggleExerciseAction } from '@/server/actions/workouts';
import { MUSCLE_GROUP_LABELS } from '@/types/domain';
import { ExerciseCard } from './exercise-card';
import type { WorkoutView } from './view';

/**
 * The flexible-pool logger.
 *
 * Two levels of commitment, which is what the product concept needs:
 *
 *  - Ticking an exercise saves immediately, so progress survives a locked phone
 *    or a closed tab mid-workout. The tick is applied locally first and the
 *    write happens behind it, so the control never feels laggy between sets.
 *  - Choosing an outcome finalises the session: it sets the status, recomputes
 *    muscle coverage and cancels the 24-hour check-in.
 */

const OUTCOMES: readonly LogOutcome[] = ['completed', 'partial', 'different', 'skipped'];

export function WorkoutLogger({
  workout,
  compact = false,
}: {
  workout: WorkoutView;
  compact?: boolean;
}) {
  const router = useRouter();

  const [selected, setSelected] = useState<Set<number>>(
    () => new Set(workout.exercises.filter((e) => e.completed).map((e) => e.number)),
  );
  const [showDetail, setShowDetail] = useState(false);
  const [notes, setNotes] = useState(workout.log?.notes ?? '');
  const [difficulty, setDifficulty] = useState<string>(
    workout.log?.perceivedDifficulty?.toString() ?? '',
  );
  const [duration, setDuration] = useState<string>(
    workout.log?.durationMinutes?.toString() ?? '',
  );
  const [toggleError, setToggleError] = useState<string | null>(null);

  const toggle = useAction(toggleExerciseAction);
  const log = useAction(logWorkoutAction);

  const count = selected.size;
  const poolSize = workout.exercises.length;
  const alreadyLogged = workout.log !== null;

  const onToggle = (number: number, next: boolean) => {
    // Optimistic: the UI moves now, the write follows.
    setSelected((current) => {
      const updated = new Set(current);
      if (next) updated.add(number);
      else updated.delete(number);
      return updated;
    });
    setToggleError(null);

    void toggle
      .run({ workoutId: workout.id, orderNumber: number, completed: next })
      .then((result) => {
        if (!result.ok) {
          // Put the tick back where the server says it is.
          setSelected((current) => {
            const reverted = new Set(current);
            if (next) reverted.delete(number);
            else reverted.add(number);
            return reverted;
          });
          setToggleError(result.message);
        }
      });
  };

  const submit = (outcome: LogOutcome) => {
    const numbers = outcome === 'skipped' ? [] : [...selected].sort((a, b) => a - b);

    void log.run(
      {
        workoutId: workout.id,
        outcome,
        completedNumbers: numbers,
        notes: notes.trim() || undefined,
        perceivedDifficulty: difficulty ? Number(difficulty) : null,
        durationMinutes: duration ? Number(duration) : null,
      },
      () => {
        if (outcome === 'skipped') setSelected(new Set());
        router.refresh();
      },
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {workout.exercises.map((exercise) => (
          <ExerciseCard
            key={exercise.number}
            exercise={exercise}
            checked={selected.has(exercise.number)}
            disabled={log.pending}
            onToggle={(next) => onToggle(exercise.number, next)}
          />
        ))}
      </div>

      {toggleError ? <Alert tone="warning">{toggleError}</Alert> : null}

      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted px-3.5 py-3 text-sm"
        aria-live="polite"
      >
        <span>
          <strong className="tabular">{count}</strong> of{' '}
          <span className="tabular">{poolSize}</span> selected
        </span>
        <span className="text-muted-foreground">
          {count === 0
            ? `Aim for ${workout.targetMin}-${workout.targetMax}`
            : count < workout.targetMin
              ? `${workout.targetMin - count} more to hit your usual range`
              : 'In your usual range'}
        </span>
      </div>

      {!compact ? (
        <div className="space-y-4 rounded-lg border border-border p-4">
          <button
            type="button"
            className="flex w-full items-center justify-between text-sm font-medium"
            onClick={() => setShowDetail((value) => !value)}
            aria-expanded={showDetail}
          >
            Add notes, difficulty or duration
            <span aria-hidden="true">{showDetail ? '-' : '+'}</span>
          </button>

          {showDetail ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="How hard did it feel?" className="sm:col-span-1">
                {(props) => (
                  <Select
                    {...props}
                    value={difficulty}
                    onChange={(event) => setDifficulty(event.currentTarget.value)}
                  >
                    <option value="">Not recorded</option>
                    {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
                      <option key={value} value={value}>
                        {value} / 10
                      </option>
                    ))}
                  </Select>
                )}
              </Field>

              <Field label="Duration (minutes)" className="sm:col-span-1">
                {(props) => (
                  <Input
                    {...props}
                    type="number"
                    min={1}
                    max={600}
                    inputMode="numeric"
                    value={duration}
                    placeholder="45"
                    onChange={(event) => setDuration(event.currentTarget.value)}
                  />
                )}
              </Field>

              <Field label="Notes" className="sm:col-span-2">
                {(props) => (
                  <Textarea
                    {...props}
                    value={notes}
                    maxLength={1000}
                    placeholder="Anything worth remembering about this session."
                    onChange={(event) => setNotes(event.currentTarget.value)}
                  />
                )}
              </Field>
            </div>
          ) : null}
        </div>
      ) : null}

      {log.error ? <Alert tone="danger">{log.error}</Alert> : null}

      {log.data ? (
        <Alert tone="success" title="Logged">
          <p>{log.data.analysisSummary}</p>
          {log.data.musclesTrained.length > 0 ? (
            <p className="mt-1 text-muted-foreground">
              Covered: {log.data.musclesTrained.map((m) => MUSCLE_GROUP_LABELS[m]).join(', ')}.
            </p>
          ) : null}
          {log.data.followUpCancelled ? (
            <p className="mt-1 text-muted-foreground">
              We will not ask you about this one tomorrow.
            </p>
          ) : null}
          {log.data.unknownNumbers.length > 0 ? (
            <p className="mt-1 text-muted-foreground">
              Ignored numbers not in this pool: {log.data.unknownNumbers.join(', ')}.
            </p>
          ) : null}
        </Alert>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        {OUTCOMES.map((outcome) => (
          <Button
            key={outcome}
            variant={outcome === 'completed' ? 'primary' : 'outline'}
            size="lg"
            disabled={log.pending}
            onClick={() => submit(outcome)}
          >
            {LOG_OUTCOME_LABELS[outcome]}
          </Button>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        {alreadyLogged
          ? 'This workout is already logged. Saving again replaces what you recorded.'
          : 'Finishing part of the pool counts. Nothing here judges a skipped session.'}
      </p>
    </div>
  );
}
