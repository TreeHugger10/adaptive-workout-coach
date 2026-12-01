import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, WorkoutStatusBadge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { WorkoutLogger } from '@/features/workouts/workout-logger';
import { toWorkoutView } from '@/features/workouts/view';
import { isAppError } from '@/lib/errors';
import { formatDateTime, formatDuration } from '@/lib/time/format';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { getWorkoutForUser } from '@/server/services/workouts';
import {
  AI_PROVIDER_LABELS,
  MUSCLE_GROUP_LABELS,
  type AiProviderId,
} from '@/types/domain';

export const metadata: Metadata = { title: 'Workout' };

export default async function WorkoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const repos = await repositories();

  let detail;
  try {
    detail = await getWorkoutForUser(repos, user.id, id);
  } catch (error) {
    // A missing workout and someone else's workout both render as "not found",
    // so the page cannot be used to discover that an id exists.
    if (isAppError(error) && (error.code === 'NOT_FOUND' || error.code === 'FORBIDDEN')) {
      notFound();
    }
    throw error;
  }

  const library = await repos.exercises.listActive();
  const workout = toWorkoutView(
    detail,
    new Map(library.map((exercise) => [exercise.slug, exercise])),
  );

  const completedCount = workout.exercises.filter((exercise) => exercise.completed).length;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to dashboard
        </Link>
      </div>

      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">{workout.title}</h1>
          <WorkoutStatusBadge status={workout.status} />
        </div>

        <p className="max-w-2xl text-sm text-muted-foreground">{workout.reasoningSummary}</p>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{formatDateTime(new Date(workout.scheduledFor), user.timezone)}</span>
          <span>{workout.isScheduled ? 'Scheduled session' : 'Unscheduled session'}</span>
          <span>
            Target {workout.targetMin}-{workout.targetMax} of {workout.exercises.length}
          </span>
          <span>
            Built by {AI_PROVIDER_LABELS[workout.source as AiProviderId] ?? workout.source}
          </span>
        </div>

        {workout.focusMuscleGroups.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {workout.focusMuscleGroups.map((group) => (
              <Badge key={group} tone="primary">
                {MUSCLE_GROUP_LABELS[group]}
              </Badge>
            ))}
          </div>
        ) : null}
      </header>

      {workout.status === 'PLANNED' && new Date(workout.scheduledFor) < new Date() ? (
        <Alert tone="warning" title="Not logged yet">
          This session has not been recorded. Tick what you managed and choose an outcome -
          partial sessions and skipped days are both useful information.
        </Alert>
      ) : null}

      <Card>
        <CardHeader
          as="h2"
          title="Exercise pool"
          description={`Pick any ${workout.targetMin}-${workout.targetMax}. The numbers are what you log against.`}
        />
        <CardBody className="pt-4">
          <WorkoutLogger workout={workout} />
        </CardBody>
      </Card>

      {workout.log ? (
        <Card>
          <CardHeader as="h2" title="What you logged" />
          <CardBody className="space-y-3 text-sm">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  Recorded
                </dt>
                <dd>{formatDateTime(new Date(workout.log.completedAt), user.timezone)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                  Exercises completed
                </dt>
                <dd className="tabular">
                  {completedCount} of {workout.exercises.length}
                </dd>
              </div>
              {workout.log.durationMinutes !== null ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    Duration
                  </dt>
                  <dd>{formatDuration(workout.log.durationMinutes)}</dd>
                </div>
              ) : null}
              {workout.log.perceivedDifficulty !== null ? (
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">
                    Perceived difficulty
                  </dt>
                  <dd className="tabular">{workout.log.perceivedDifficulty} / 10</dd>
                </div>
              ) : null}
            </dl>

            {workout.log.notes ? (
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Notes</p>
                <p className="whitespace-pre-line">{workout.log.notes}</p>
              </div>
            ) : null}

            {workout.log.analysisSummary ? (
              <Alert tone="info" title="Coach summary">
                <p>{workout.log.analysisSummary}</p>
                {workout.log.analysisSource ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    From{' '}
                    {AI_PROVIDER_LABELS[workout.log.analysisSource as AiProviderId] ??
                      workout.log.analysisSource}
                    .
                  </p>
                ) : null}
              </Alert>
            ) : null}

            {workout.musclesTrained.length > 0 ? (
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  Muscle groups trained
                </p>
                <p>
                  {workout.musclesTrained
                    .map((group) => MUSCLE_GROUP_LABELS[group])
                    .join(', ')}
                </p>
              </div>
            ) : null}
          </CardBody>
        </Card>
      ) : null}
    </div>
  );
}
