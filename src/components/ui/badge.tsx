import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';
import {
  COVERAGE_LEVEL_LABELS,
  WORKOUT_STATUS_LABELS,
  type CoverageLevel,
  type WorkoutStatus,
} from '@/types/domain';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'border-border bg-muted text-muted-foreground',
        primary: 'border-transparent bg-primary-muted text-primary',
        success: 'border-transparent bg-success-muted text-success',
        warning: 'border-transparent bg-warning-muted text-warning-foreground',
        danger: 'border-transparent bg-danger-muted text-danger',
        outline: 'border-border bg-transparent text-foreground',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

export function Badge({
  className,
  tone,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

const STATUS_TONE: Record<WorkoutStatus, VariantProps<typeof badgeVariants>['tone']> = {
  PLANNED: 'primary',
  COMPLETED: 'success',
  PARTIAL: 'warning',
  // A skipped workout is information, not a failure, so it is shown neutrally
  // rather than in an alarming colour.
  SKIPPED: 'neutral',
};

export function WorkoutStatusBadge({ status }: { status: WorkoutStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{WORKOUT_STATUS_LABELS[status]}</Badge>;
}

const COVERAGE_DOT: Record<CoverageLevel, string> = {
  not_recent: 'bg-coverage-none',
  low: 'bg-coverage-low',
  moderate: 'bg-coverage-moderate',
  high: 'bg-coverage-high',
};

/** Coverage is an ordered magnitude, so it uses one hue rather than a scale. */
export function CoverageBadge({ level }: { level: CoverageLevel }) {
  return (
    <Badge tone="outline">
      <span className={cn('size-2 rounded-full', COVERAGE_DOT[level])} aria-hidden="true" />
      {COVERAGE_LEVEL_LABELS[level]}
    </Badge>
  );
}

export { badgeVariants, COVERAGE_DOT };
