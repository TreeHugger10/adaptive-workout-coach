'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { useAction } from '@/components/use-action';
import { demoSignInAction, signInAction, signUpAction } from '@/server/actions/auth';

/**
 * Sign-in and sign-up.
 *
 * The browser's own timezone is submitted with sign-up so that scheduling is
 * correct from the very first workout, rather than defaulting to UTC and
 * delivering someone's 16:30 reminder at a surprising hour.
 */

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

type Mode = 'sign-in' | 'sign-up';

export function AuthForms({ demoEnabled }: { demoEnabled: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('sign-in');

  const signIn = useAction(signInAction);
  const signUp = useAction(signUpAction);
  const demo = useAction(demoSignInAction);

  const active = mode === 'sign-in' ? signIn : signUp;

  const goTo = (redirectTo: string) => {
    router.replace(redirectTo);
    router.refresh();
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    const email = String(form.get('email') ?? '');
    const password = String(form.get('password') ?? '');

    if (mode === 'sign-in') {
      void signIn.run({ email, password }, (data) => goTo(data.redirectTo));
      return;
    }

    void signUp.run(
      {
        email,
        password,
        name: String(form.get('name') ?? '') || undefined,
        timezone: browserTimeZone(),
      },
      (data) => goTo(data.redirectTo),
    );
  };

  return (
    <div className="space-y-5">
      <div
        className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-muted p-1"
        role="tablist"
        aria-label="Sign in or create an account"
      >
        {(['sign-in', 'sign-up'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => {
              setMode(value);
              signIn.reset();
              signUp.reset();
            }}
            className={
              mode === value
                ? 'min-h-9 rounded-md bg-card text-sm font-medium shadow-sm'
                : 'min-h-9 rounded-md text-sm text-muted-foreground hover:text-foreground'
            }
          >
            {value === 'sign-in' ? 'Sign in' : 'Create account'}
          </button>
        ))}
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {mode === 'sign-up' ? (
          <Field label="Name" hint="Optional, used to greet you." error={signUp.fieldErrors.name}>
            {(props) => (
              <Input {...props} name="name" autoComplete="name" placeholder="Sam Rivera" />
            )}
          </Field>
        ) : null}

        <Field label="Email" error={active.fieldErrors.email}>
          {(props) => (
            <Input
              {...props}
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
            />
          )}
        </Field>

        <Field
          label="Password"
          hint={mode === 'sign-up' ? 'At least 10 characters.' : undefined}
          error={active.fieldErrors.password}
        >
          {(props) => (
            <Input
              {...props}
              name="password"
              type="password"
              required
              autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'}
              minLength={mode === 'sign-up' ? 10 : undefined}
            />
          )}
        </Field>

        {active.error ? <Alert tone="danger">{active.error}</Alert> : null}

        <Button type="submit" full size="lg" disabled={active.pending}>
          {active.pending
            ? 'Working...'
            : mode === 'sign-in'
              ? 'Sign in'
              : 'Create account'}
        </Button>
      </form>

      {demoEnabled ? (
        <>
          <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>

          <div className="space-y-2">
            <Button
              variant="outline"
              full
              size="lg"
              disabled={demo.pending}
              onClick={() => void demo.run(undefined, (data) => goTo(data.redirectTo))}
            >
              {demo.pending ? 'Loading demo...' : 'Explore the demo account'}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Three weeks of seeded training history, a pending check-in and an upcoming
              workout. No sign-up required.
            </p>
            {demo.error ? <Alert tone="warning">{demo.error}</Alert> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
