import { History } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, WorkoutStatusBadge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { ExerciseSummaryRow } from '@/features/workouts/exercise-card';
import { toWorkoutView } from '@/features/workouts/view';
import { formatDateTime, formatDuration } from '@/lib/time/format';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { MUSCLE_GROUP_LABELS } from '@/types/domain';

export const metadata: Metadata = { title: 'History' };

const HISTORY_LIMIT = 40;

export default async function HistoryPage() {
  const user = await requireUser();
  const repos = await repositories();

  const [details, library, counts] = await Promise.all([
    repos.workouts.list(user.id, { limit: HISTORY_LIMIT }),
    repos.exercises.listActive(),
    repos.workouts.countByStatus(user.id),
  ]);

  const libraryMap = new Map(library.map((exercise) => [exercise.slug, exercise]));
  const workouts = details.map((detail) => toWorkoutView(detail, libraryMap));

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Workout history</h1>
        <p className="text-sm text-muted-foreground">
          Every session, what was offered, and what you actually did.
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        <Badge tone="success">{counts.COMPLETED} completed</Badge>
        <Badge tone="warning">{counts.PARTIAL} partial</Badge>
        <Badge tone="neutral">{counts.SKIPPED} skipped</Badge>
        <Badge tone="primary">{counts.PLANNED} planned</Badge>
      </div>

      {workouts.length === 0 ? (
        <EmptyState
          icon={History}
          title="No workouts yet"
          description="Once you generate and log a session it will appear here with the full exercise pool."
        />
      ) : (
        <div className="space-y-3">
          {workouts.map((workout) => {
            const completed = workout.exercises.filter((exercise) => exercise.completed);

            return (
              <Card key={workout.id}>
                {/*
                  A native <details> gives expand/collapse with keyboard support,
                  correct semantics and no JavaScript.
                */}
                <details className="group">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-5 py-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="truncate font-medium">{workout.title}</p>
                      <p className="tabular text-xs text-muted-foreground">
                        {formatDateTime(new Date(workout.scheduledFor), user.timezone)} &middot;{' '}
                        {workout.isScheduled ? 'Scheduled' : 'Unscheduled'} &middot;{' '}
                        {completed.length}/{workout.exercises.length} completed
                        {workout.log?.durationMinutes
                          ? ` · ${formatDuration(workout.log.durationMinutes)}`
                          : ''}
                      </p>
                    </div>
                    <WorkoutStatusBadge status={workout.status} />
                    <span
                      className="text-xs text-muted-foreground group-open:hidden"
                      aria-hidden="true"
                    >
                      Expand
                    </span>
                    <span
                      className="hidden text-xs text-muted-foreground group-open:inline"
                      aria-hidden="true"
                    >
                      Collapse
                    </span>
                  </summary>

                  <div className="space-y-4 border-t border-border px-5 py-4 text-sm">
                    <p className="text-muted-foreground">{workout.reasoningSummary}</p>

                    <div>
                      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Exercise pool
                      </h3>
                      <ul className="divide-y divide-border/60">
                        {workout.exercises.map((exercise) => (
                          <ExerciseSummaryRow key={exercise.number} exercise={exercise} />
                        ))}
                      </ul>
                    </div>

                    {workout.musclesTrained.length > 0 ? (
                      <div>
                        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Muscle groups trained
                        </h3>
                        <div className="flex flex-wrap gap-1.5">
                          {workout.musclesTrained.map((group) => (
                            <Badge key={group} tone="outline">
                              {MUSCLE_GROUP_LABELS[group]}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {workout.log?.notes ? (
                      <div>
                        <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Notes
                        </h3>
                        <p className="whitespace-pre-line">{workout.log.notes}</p>
                      </div>
                    ) : null}

                    {workout.log?.analysisSummary ? (
                      <p className="rounded-lg bg-muted p-3 text-muted-foreground">
                        {workout.log.analysisSummary}
                      </p>
                    ) : null}

                    <Link
                      href={`/workout/${workout.id}`}
                      className="inline-block font-medium text-primary underline underline-offset-4"
                    >
                      Open this workout
                    </Link>
                  </div>
                </details>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
