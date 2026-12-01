'use client';

import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardFooter, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Textarea } from '@/components/ui/form';
import { useAction } from '@/components/use-action';
import { completeOnboardingAction } from '@/server/actions/settings';
import { cn } from '@/lib/utils';
import {
  CardioFieldset,
  EquipmentFieldset,
  GoalsFieldset,
  RestrictionsFieldset,
  ScheduleFieldset,
  SessionFieldset,
  defaultProfileFormState,
  toOnboardingPayload,
  type ExerciseOption,
  type ProfileFormState,
} from './profile-fields';

/**
 * First-run onboarding.
 *
 * A five-step wizard rather than one long page: the question set is genuinely
 * long, and splitting it keeps each screen answerable in a few taps. Validation
 * runs on the server when the last step is submitted; any field error is
 * reported with a jump back to the step that owns it, so a problem is never a
 * dead end.
 */

interface Step {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** Which payload fields this step is responsible for. */
  readonly fields: readonly string[];
}

const STEPS: readonly Step[] = [
  {
    id: 'equipment',
    title: 'Your equipment',
    description: 'Workouts will only ever use what you have.',
    fields: ['equipment'],
  },
  {
    id: 'goals',
    title: 'Your goals',
    description: 'This shapes which muscle groups get emphasis.',
    fields: ['goals', 'name'],
  },
  {
    id: 'sessions',
    title: 'Sessions',
    description: 'How often, how long, and what shape.',
    fields: ['weeklyFrequency', 'sessionMinutes', 'workoutStyle'],
  },
  {
    id: 'schedule',
    title: 'Schedule',
    description: 'When workouts should be ready and reminders delivered.',
    fields: ['workoutDays', 'workoutTime', 'timezone'],
  },
  {
    id: 'preferences',
    title: 'Preferences',
    description: 'Anything to avoid, and your running or cardio pattern.',
    fields: [
      'dislikedExercises',
      'cannotDoExercises',
      'avoidEquipment',
      'limitations',
      'runs',
      'cardio',
      'notes',
    ],
  },
];

export function OnboardingForm({
  exercises,
  initialTimezone,
  initialName,
}: {
  exercises: readonly ExerciseOption[];
  initialTimezone: string;
  initialName: string;
}) {
  const router = useRouter();
  const { run, pending, error, fieldErrors } = useAction(completeOnboardingAction);

  const [stepIndex, setStepIndex] = useState(0);
  const [state, setState] = useState<ProfileFormState>(() => ({
    ...defaultProfileFormState(initialTimezone),
    name: initialName,
  }));

  const patch = (changes: Partial<ProfileFormState>) =>
    setState((current) => ({ ...current, ...changes }));

  const step = STEPS[stepIndex]!;
  const isLast = stepIndex === STEPS.length - 1;

  /** The first step that owns a field the server rejected. */
  const errorStepIndex = STEPS.findIndex((candidate) =>
    candidate.fields.some((field) => fieldErrors[field]),
  );

  const submit = () => {
    void run(toOnboardingPayload(state), (data) => {
      router.replace(data.redirectTo);
      router.refresh();
    });
  };

  return (
    <div className="space-y-5">
      {/* ----------------------------------------------------- progress */}
      <ol className="flex flex-wrap gap-2" aria-label="Onboarding steps">
        {STEPS.map((candidate, index) => {
          const done = index < stepIndex;
          const active = index === stepIndex;
          return (
            <li key={candidate.id}>
              <button
                type="button"
                onClick={() => setStepIndex(index)}
                aria-current={active ? 'step' : undefined}
                className={cn(
                  'flex min-h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground'
                    : done
                      ? 'bg-primary-muted text-primary'
                      : 'bg-muted text-muted-foreground hover:text-foreground',
                )}
              >
                {done ? (
                  <Check className="size-3.5" aria-hidden="true" />
                ) : (
                  <span className="tabular">{index + 1}</span>
                )}
                {candidate.title}
              </button>
            </li>
          );
        })}
      </ol>

      <Card>
        <CardHeader as="h2" title={step.title} description={step.description} />
        <CardBody className="space-y-6 pt-4">
          {step.id === 'equipment' ? (
            <EquipmentFieldset state={state} patch={patch} error={fieldErrors.equipment} />
          ) : null}

          {step.id === 'goals' ? (
            <>
              <Field label="What should we call you?" hint="Optional." error={fieldErrors.name}>
                {(props) => (
                  <Input
                    {...props}
                    value={state.name}
                    autoComplete="name"
                    placeholder="Sam"
                    onChange={(event) => patch({ name: event.currentTarget.value })}
                  />
                )}
              </Field>
              <GoalsFieldset state={state} patch={patch} error={fieldErrors.goals} />
            </>
          ) : null}

          {step.id === 'sessions' ? (
            <SessionFieldset state={state} patch={patch} errors={fieldErrors} />
          ) : null}

          {step.id === 'schedule' ? (
            <ScheduleFieldset state={state} patch={patch} errors={fieldErrors} />
          ) : null}

          {step.id === 'preferences' ? (
            <>
              <RestrictionsFieldset state={state} patch={patch} exercises={exercises} />
              <CardioFieldset state={state} patch={patch} />
              <Field label="Anything else?" hint="Optional.">
                {(props) => (
                  <Textarea
                    {...props}
                    value={state.notes}
                    maxLength={1000}
                    placeholder="Happy with a flexible pool. Keep core work in every session."
                    onChange={(event) => patch({ notes: event.currentTarget.value })}
                  />
                )}
              </Field>
            </>
          ) : null}

          {error ? (
            <Alert tone="danger" title="We could not save that">
              <p>{error}</p>
              {errorStepIndex >= 0 && errorStepIndex !== stepIndex ? (
                <p className="mt-2">
                  <button
                    type="button"
                    className="font-medium underline underline-offset-4"
                    onClick={() => setStepIndex(errorStepIndex)}
                  >
                    Go to {STEPS[errorStepIndex]!.title}
                  </button>
                </p>
              ) : null}
            </Alert>
          ) : null}
        </CardBody>

        <CardFooter className="justify-between">
          <Button
            variant="ghost"
            disabled={stepIndex === 0 || pending}
            onClick={() => setStepIndex((index) => Math.max(0, index - 1))}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </Button>

          {isLast ? (
            <Button onClick={submit} disabled={pending} size="lg">
              {pending ? 'Setting up...' : 'Finish setup'}
            </Button>
          ) : (
            <Button
              onClick={() => setStepIndex((index) => Math.min(STEPS.length - 1, index + 1))}
              disabled={pending}
            >
              Continue
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          )}
        </CardFooter>
      </Card>

      <p className="text-center text-xs text-muted-foreground">
        You can change all of this later in Settings. Step {stepIndex + 1} of {STEPS.length}.
      </p>
    </div>
  );
}
