'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { Field, Fieldset, Input, OptionCard, OptionGrid, Textarea } from '@/components/ui/form';
import { useAction } from '@/components/use-action';
import { saveSettingsAction } from '@/server/actions/settings';
import {
  AI_PROVIDER_LABELS,
  type AiProviderId,
  type ThemePreference,
} from '@/types/domain';
import {
  CardioFieldset,
  EquipmentFieldset,
  GoalsFieldset,
  RestrictionsFieldset,
  SessionFieldset,
  type ExerciseOption,
  type ProfileFormState,
} from './profile-fields';

/**
 * Settings.
 *
 * The same question set as onboarding, on one page, because an existing user is
 * changing one thing rather than answering everything for the first time.
 */
export function SettingsForm({
  initial,
  exercises,
  availableProviders,
  dataDriver,
}: {
  initial: ProfileFormState & { themePreference: ThemePreference; aiProvider: AiProviderId };
  exercises: readonly ExerciseOption[];
  availableProviders: readonly AiProviderId[];
  dataDriver: 'postgres' | 'memory';
}) {
  const router = useRouter();
  const { run, pending, error, fieldErrors, data } = useAction(saveSettingsAction);

  const [state, setState] = useState<ProfileFormState>(initial);
  const [aiProvider, setAiProvider] = useState<AiProviderId>(initial.aiProvider);

  const patch = (changes: Partial<ProfileFormState>) =>
    setState((current) => ({ ...current, ...changes }));

  const submit = () => {
    void run(
      {
        name: state.name.trim() || undefined,
        timezone: state.timezone,
        equipment: state.equipment,
        goals: state.goals,
        weeklyFrequency: state.weeklyFrequency,
        sessionMinutes: state.sessionMinutes,
        workoutStyle: state.workoutStyle,
        dislikedExercises: state.dislikedExercises,
        cannotDoExercises: state.cannotDoExercises,
        avoidEquipment: state.avoidEquipment,
        limitations: state.limitations,
        substitutions: state.substitutions,
        runs: state.runs,
        cardio: state.runs ? state.cardio : undefined,
        notes: state.notes.trim() || undefined,
        themePreference: initial.themePreference,
        aiProvider,
      },
      () => router.refresh(),
    );
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader as="h2" title="You" />
        <CardBody className="space-y-5">
          <Field label="Name" error={fieldErrors.name}>
            {(props) => (
              <Input
                {...props}
                value={state.name}
                autoComplete="name"
                onChange={(event) => patch({ name: event.currentTarget.value })}
              />
            )}
          </Field>
          <Field
            label="Timezone"
            hint="Scheduling, reminders and follow-ups all use this."
            error={fieldErrors.timezone}
          >
            {(props) => (
              <Input
                {...props}
                value={state.timezone}
                onChange={(event) => patch({ timezone: event.currentTarget.value })}
              />
            )}
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="Equipment" />
        <CardBody>
          <EquipmentFieldset state={state} patch={patch} error={fieldErrors.equipment} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="Goals" />
        <CardBody>
          <GoalsFieldset state={state} patch={patch} error={fieldErrors.goals} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="Sessions" />
        <CardBody>
          <SessionFieldset state={state} patch={patch} errors={fieldErrors} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="Restrictions and preferences" />
        <CardBody>
          <RestrictionsFieldset state={state} patch={patch} exercises={exercises} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="Running and cardio" />
        <CardBody>
          <CardioFieldset state={state} patch={patch} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          as="h2"
          title="AI coach"
          description="Which provider writes your workout titles and explanations."
        />
        <CardBody className="space-y-4">
          <Fieldset
            legend="Provider"
            hint="The built-in engine always works. Other providers appear here only when an API key is configured on the server."
          >
            <OptionGrid className="lg:grid-cols-3">
              {(['deterministic', 'anthropic', 'openai'] as const).map((provider) => {
                const available = availableProviders.includes(provider);
                return (
                  <OptionCard
                    key={provider}
                    type="radio"
                    name="aiProvider"
                    label={AI_PROVIDER_LABELS[provider]}
                    description={available ? undefined : 'No API key configured'}
                    checked={aiProvider === provider}
                    disabled={!available}
                    onChange={() => setAiProvider(provider)}
                  />
                );
              })}
            </OptionGrid>
          </Fieldset>

          <Alert tone="info">
            Exercise selection is always constrained by the workout engine. A provider chooses
            and orders from candidates you can actually perform, and a response that cannot be
            reconciled is discarded in favour of the built-in engine.
          </Alert>
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="Notes for your coach" />
        <CardBody>
          <Field label="Anything else worth knowing?">
            {(props) => (
              <Textarea
                {...props}
                value={state.notes}
                maxLength={1000}
                onChange={(event) => patch({ notes: event.currentTarget.value })}
              />
            )}
          </Field>
        </CardBody>
      </Card>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {data !== null && !error ? <Alert tone="success">Settings saved.</Alert> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={submit} disabled={pending}>
          {pending ? 'Saving...' : 'Save settings'}
        </Button>
        <p className="text-xs text-muted-foreground">
          Storage driver: {dataDriver === 'memory' ? 'in-memory (demo)' : 'PostgreSQL'}
        </p>
      </div>
    </div>
  );
}
