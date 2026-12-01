import { cva, type VariantProps } from 'class-variance-authority';
import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Alerts, empty states and loading placeholders.
 *
 * Every state the pages can be in has a component here, so no screen falls back
 * to a blank area or an unexplained spinner.
 */

const alertVariants = cva('flex gap-3 rounded-lg border p-3.5 text-sm', {
  variants: {
    tone: {
      info: 'border-border bg-muted text-foreground',
      success: 'border-success/30 bg-success-muted text-foreground',
      warning: 'border-warning/35 bg-warning-muted text-warning-foreground',
      danger: 'border-danger/35 bg-danger-muted text-foreground',
    },
  },
  defaultVariants: { tone: 'info' },
});

const ALERT_ICON = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
} as const;

export function Alert({
  tone = 'info',
  title,
  children,
  className,
  ...props
}: ComponentProps<'div'> &
  VariantProps<typeof alertVariants> & {
    title?: ReactNode;
  }) {
  const Icon = ALERT_ICON[tone ?? 'info'];
  return (
    <div
      className={cn(alertVariants({ tone }), className)}
      // Errors and warnings are announced; informational copy is not, to avoid
      // interrupting a screen-reader user mid-task.
      role={tone === 'danger' || tone === 'warning' ? 'alert' : undefined}
      {...props}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        {title ? <p className="font-medium leading-snug">{title}</p> : null}
        {children ? <div className="leading-relaxed">{children}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: typeof Info;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-card border border-dashed border-border px-6 py-12 text-center',
        className,
      )}
    >
      {Icon ? (
        <span className="flex size-11 items-center justify-center rounded-full bg-muted">
          <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
      ) : null}
      <div className="space-y-1">
        <p className="font-medium">{title}</p>
        {description ? (
          <p className="mx-auto max-w-sm text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <Loader2 className={cn('size-4 animate-spin', className)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('animate-pulse rounded-lg bg-muted', className)}
      aria-hidden="true"
      {...props}
    />
  );
}

/** Page-level loading placeholder used by route `loading.tsx` files. */
export function PageSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4" role="status" aria-label="Loading page">
      <Skeleton className="h-8 w-56" />
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-32 w-full" />
      ))}
    </div>
  );
}

export { alertVariants };
