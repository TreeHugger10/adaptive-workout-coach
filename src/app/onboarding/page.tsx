import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { OnboardingForm } from '@/features/onboarding/onboarding-form';
import type { ExerciseOption } from '@/features/onboarding/profile-fields';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { needsOnboarding } from '@/server/services/onboarding';
import { EXERCISE_CATEGORY_LABELS } from '@/types/domain';

export const metadata: Metadata = { title: 'Set up your training' };

export default async function OnboardingPage() {
  const user = await requireUser();
  if (!needsOnboarding(user)) redirect('/dashboard');

  const repos = await repositories();
  const library = await repos.exercises.listActive();

  // Only the fields the picker renders are sent to the client, not the whole
  // library with instructions and muscle maps.
  const exercises: ExerciseOption[] = library
    .map((exercise) => ({
      slug: exercise.slug,
      name: exercise.name,
      category: EXERCISE_CATEGORY_LABELS[exercise.category],
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <main id="main" className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <header className="mb-6 space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Set up your training</h1>
        <p className="text-sm text-muted-foreground">
          Five short steps. This is what the workout engine uses to build your sessions, and you
          can change any of it later.
        </p>
      </header>

      <OnboardingForm
        exercises={exercises}
        initialTimezone={user.timezone}
        initialName={user.name ?? ''}
      />
    </main>
  );
}
