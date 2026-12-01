import type { Metadata } from 'next';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { ThemeToggle } from '@/components/layout/theme';
import { SettingsForm } from '@/features/onboarding/settings-form';
import type { ExerciseOption, ProfileFormState } from '@/features/onboarding/profile-fields';
import { EMPTY_CARDIO } from '@/features/onboarding/profile-fields';
import { availableProviderIds } from '@/lib/ai';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { loadSettingsFormValues } from '@/server/services/onboarding';
import { EXERCISE_CATEGORY_LABELS } from '@/types/domain';

export const metadata: Metadata = { title: 'Settings' };

export default async function SettingsPage() {
  const user = await requireUser();
  const repos = await repositories();

  const [values, library] = await Promise.all([
    loadSettingsFormValues(repos, user.id),
    repos.exercises.listActive(),
  ]);

  const exercises: ExerciseOption[] = library
    .map((exercise) => ({
      slug: exercise.slug,
      name: exercise.name,
      category: EXERCISE_CATEGORY_LABELS[exercise.category],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const initial: ProfileFormState & {
    themePreference: typeof user.themePreference;
    aiProvider: typeof user.aiProvider;
  } = {
    name: values.name ?? '',
    timezone: values.timezone,
    equipment: [...values.equipment],
    goals: [...values.goals],
    weeklyFrequency: values.weeklyFrequency,
    // Schedule lives on its own page; these satisfy the shared state shape.
    workoutDays: [],
    workoutTime: '17:00',
    sessionMinutes: values.sessionMinutes,
    workoutStyle: values.workoutStyle,
    dislikedExercises: [...values.dislikedExercises],
    cannotDoExercises: [...values.cannotDoExercises],
    avoidEquipment: [...values.avoidEquipment],
    limitations: values.limitations,
    substitutions: values.substitutions,
    runs: values.runs,
    cardio: values.cardio ?? EMPTY_CARDIO,
    notes: values.notes ?? '',
    themePreference: user.themePreference,
    aiProvider: user.aiProvider,
  };

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Everything the workout engine uses to build your sessions.
        </p>
      </header>

      {user.isDemo ? (
        <Alert tone="info" title="Demo account">
          You are signed in to the shared demo account. Changes here affect what the next
          visitor sees, and the in-memory driver resets when the server restarts.
        </Alert>
      ) : null}

      <Card>
        <CardHeader as="h2" title="Appearance" description="Light, dark or follow your system." />
        <CardBody>
          <ThemeToggle initial={user.themePreference} />
        </CardBody>
      </Card>

      <SettingsForm
        initial={initial}
        exercises={exercises}
        availableProviders={availableProviderIds()}
        dataDriver={repos.driver}
      />
    </div>
  );
}
