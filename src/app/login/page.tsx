import { Dumbbell } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card, CardBody } from '@/components/ui/card';
import { AuthForms } from '@/features/auth/auth-forms';
import { currentUser } from '@/server/auth/session';
import { demoLoginEnabled } from '@/server/services/auth';
import { needsOnboarding } from '@/server/services/onboarding';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage() {
  const user = await currentUser();
  if (user) redirect(needsOnboarding(user) ? '/onboarding' : '/dashboard');

  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-7 space-y-3 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Dumbbell className="size-6" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">Adaptive Workout Coach</h1>
        <p className="text-sm text-muted-foreground">
          Flexible workouts that adapt to what you actually complete.
        </p>
      </div>

      <Card>
        <CardBody>
          <AuthForms demoEnabled={demoLoginEnabled()} />
        </CardBody>
      </Card>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        This is a portfolio project. It is not medical advice and does not diagnose injuries.
      </p>
    </main>
  );
}
