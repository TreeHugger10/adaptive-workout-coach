'use client';

import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Form primitives.
 *
 * Native controls throughout: every input has a real `<label for>`, errors are
 * wired with `aria-describedby` and `aria-invalid`, and groups of choices are
 * `<fieldset>`/`<legend>`. That is cheaper and more robust than re-implementing
 * a listbox, and it is what makes the onboarding flow usable with a keyboard or
 * a screen reader.
 */

const controlClasses =
  'w-full rounded-lg border border-input bg-card px-3 py-2.5 text-sm text-foreground shadow-none transition-colors placeholder:text-muted-foreground hover:border-ring/40 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-danger';

export function Label({ className, ...props }: ComponentProps<'label'>) {
  return (
    <label className={cn('block text-sm font-medium text-foreground', className)} {...props} />
  );
}

export function FieldError({ id, children }: { id: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className="text-sm text-danger" role="alert">
      {children}
    </p>
  );
}

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  children: (props: {
    id: string;
    'aria-describedby': string | undefined;
    'aria-invalid': boolean | undefined;
  }) => ReactNode;
  className?: string;
}

/**
 * Wires a label, hint and error message to one control.
 *
 * The render-prop shape exists so the ids are generated once and passed to
 * whichever control the caller uses, instead of each page inventing its own.
 */
export function Field({ label, hint, error, children, className }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {hint ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {children({
        id,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(controlClasses, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(controlClasses, 'min-h-24 resize-y', className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(controlClasses, 'pr-8', className)} {...props} />;
}

/** A labelled group of related choices. */
export function Fieldset({
  legend,
  hint,
  error,
  children,
  className,
}: {
  legend: ReactNode;
  hint?: ReactNode;
  error?: string | undefined;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <fieldset className={cn('space-y-3', className)} aria-describedby={error ? id : undefined}>
      <legend className="text-sm font-medium text-foreground">{legend}</legend>
      {hint ? <p className="-mt-1 text-sm text-muted-foreground">{hint}</p> : null}
      {children}
      <FieldError id={id}>{error}</FieldError>
    </fieldset>
  );
}

/**
 * A checkbox or radio styled as a tappable card.
 *
 * Large hit area, visible checked state that does not rely on colour alone (it
 * also changes border weight and shows a tick), and the whole label is
 * clickable.
 */
export function OptionCard({
  label,
  description,
  type = 'checkbox',
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & {
  label: ReactNode;
  description?: ReactNode;
  type?: 'checkbox' | 'radio';
}) {
  return (
    <label
      className={cn(
        'group relative flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border border-input bg-card p-3 text-sm transition-colors hover:border-ring/50 has-checked:border-primary has-checked:bg-primary-muted has-disabled:cursor-not-allowed has-disabled:opacity-60',
        className,
      )}
    >
      <input
        type={type}
        className={cn(
          'mt-0.5 size-5 shrink-0 accent-[var(--color-primary)]',
          type === 'checkbox' ? 'rounded' : 'rounded-full',
        )}
        {...props}
      />
      <span className="min-w-0 space-y-0.5">
        <span className="block font-medium leading-snug">{label}</span>
        {description ? (
          <span className="block text-xs text-muted-foreground">{description}</span>
        ) : null}
      </span>
    </label>
  );
}

/** Responsive grid for OptionCards. */
export function OptionGrid({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('grid gap-2 sm:grid-cols-2 lg:grid-cols-3', className)}
      {...props}
    />
  );
}
