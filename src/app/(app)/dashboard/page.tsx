import { CalendarClock, Dumbbell, Flame, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge, WorkoutStatusBadge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardFooter, CardHeader, Stat } from '@/components/ui/card';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { CoverageSnapshot } from '@/features/muscle-balance/coverage-chart';
import { GenerateWorkoutButton } from '@/features/workouts/generate-button';
import { WorkoutLogger } from '@/features/workouts/workout-logger';
import { toWorkoutView } from '@/features/workouts/view';
import { formatDateTime, formatRelativeDay, formatTime } from '@/lib/time/format';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { loadDashboard, TODAY_STATUS_LABELS } from '@/server/services/dashboard';
import {
  MUSCLE_GROUP_LABELS,
  WEEKDAY_SHORT,
  type Weekday,
  AI_PROVIDER_LABELS,
  type AiProviderId,
} from '@/types/domain';

export const metadata: Metadata = { title: 'Dashboard' };

const STATUS_TONE = {
  workout_scheduled_today: 'primary',
  workout_waiting_to_be_logged: 'warning',
  workout_completed: 'success',
  workout_partial: 'warning',
  workout_skipped: 'neutral',
  rest_day: 'neutral',
} as const;

function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default async function DashboardPage() {
  const user = await requireUser();
  const repos = await repositories();
  const now = new Date();

  const [dashboard, library] = await Promise.all([
    loadDashboard(repos, user.id, now),
    repos.exercises.listActive(),
  ]);

  const libraryMap = new Map(library.map((exercise) => [exercise.slug, exercise]));

  const todayView = dashboard.todayWorkout
    ? toWorkoutView(dashboard.todayWorkout, libraryMap)
    : null;
  const nextView = dashboard.nextWorkout
    ? toWorkoutView(dashboard.nextWorkout, libraryMap)
    : null;

  const localHour = Number(formatTime(now, user.timezone).slice(0, 2));
  const firstName = (user.name ?? '').trim().split(' ')[0];

  return (
    <div className="space-y-6">
      {/* ------------------------------------------------------- greeting */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {greeting(localHour)}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="text-sm text-muted-foreground">
            {formatRelativeDay(now, user.timezone, now)} &middot;{' '}
            <Badge tone={STATUS_TONE[dashboard.todayStatus]}>
              {TODAY_STATUS_LABELS[dashboard.todayStatus]}
            </Badge>
          </p>
        </div>
        <GenerateWorkoutButton hasTodayWorkout={todayView !== null} />
      </header>

      {/* ------------------------------------------ pending 24h check-in */}
      {dashboard.pendingFollowUp && dashboard.pendingFollowUp.workoutSessionId ? (
        <Alert tone="warning" title={dashboard.pendingFollowUp.title}>
          <p>{dashboard.pendingFollowUp.message}</p>
          <p className="mt-2">
            <Link
              href={`/workout/${dashboard.pendingFollowUp.workoutSessionId}`}
              className="font-medium underline underline-offset-4"
            >
              Tell us how it went
            </Link>
          </p>
        </Alert>
      ) : null}

      {/* -------------------------------------------------- today's card */}
      {todayView ? (
        <Card>
          <CardHeader
            as="h2"
            title={todayView.title}
            description={todayView.reasoningSummary}
            action={<WorkoutStatusBadge status={todayView.status} />}
          />
          <CardBody className="space-y-4 pt-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>{formatDateTime(new Date(todayView.scheduledFor), user.timezone)}</span>
              <span>{todayView.isScheduled ? 'Scheduled' : 'Unscheduled'}</span>
              <span>
                Pick {todayView.targetMin}-{todayView.targetMax} of {todayView.exercises.length}
              </span>
              <span>
                Built by {AI_PROVIDER_LABELS[todayView.source as AiProviderId] ?? todayView.source}
              </span>
            </div>

            <WorkoutLogger workout={todayView} />
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardBody>
            <EmptyState
              icon={Dumbbell}
              title={
                dashboard.todayStatus === 'rest_day'
                  ? 'Rest day'
                  : 'No workout generated for today yet'
              }
              description={
                dashboard.todayStatus === 'rest_day'
                  ? 'Nothing is scheduled today. You can still build a session whenever you want one.'
                  : 'Your scheduled session will be generated automatically, or you can build one now.'
              }
              action={<GenerateWorkoutButton hasTodayWorkout={false} />}
            />
          </CardBody>
        </Card>
      )}

      {/* ------------------------------------------------------ next up */}
      {nextView ? (
        <Card>
          <CardHeader
            as="h2"
            title="Next workout"
            description={nextView.title}
            action={
              <Badge tone="primary">
                {formatRelativeDay(new Date(nextView.scheduledFor), user.timezone, now)}
              </Badge>
            }
          />
          <CardFooter>
            <span className="text-sm text-muted-foreground">
              {formatDateTime(new Date(nextView.scheduledFor), user.timezone)} &middot;{' '}
              {nextView.exercises.length} options
            </span>
            <ButtonLink href={`/workout/${nextView.id}`} variant="outline" size="sm">
              View
            </ButtonLink>
          </CardFooter>
        </Card>
      ) : null}

      {/* ----------------------------------------- consistency + balance */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader as="h2" title="Consistency" description="Last 28 days" />
          <CardBody>
            <dl className="grid grid-cols-2 gap-5 sm:grid-cols-4">
              <Stat
                label="Streak"
                value={dashboard.consistency.streak}
                hint={
                  <span className="inline-flex items-center gap-1">
                    <Flame className="size-3" aria-hidden="true" />
                    logged in a row
                  </span>
                }
              />
              <Stat label="Completed" value={dashboard.consistency.completedInWindow} />
              <Stat label="Partial" value={dashboard.consistency.partialInWindow} />
              <Stat label="Skipped" value={dashboard.consistency.skippedInWindow} />
            </dl>

            {dashboard.scheduledWeekdays.length > 0 ? (
              <div className="mt-5 space-y-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Workout days
                </p>
                <div className="flex gap-1.5">
                  {([0, 1, 2, 3, 4, 5, 6] as Weekday[]).map((weekday) => {
                    const scheduled = dashboard.scheduledWeekdays.includes(weekday);
                    return (
                      <span
                        key={weekday}
                        className={
                          scheduled
                            ? 'flex size-8 items-center justify-center rounded-md bg-primary-muted text-xs font-medium text-primary'
                            : 'flex size-8 items-center justify-center rounded-md bg-muted text-xs text-muted-foreground'
                        }
                      >
                        {WEEKDAY_SHORT[weekday].slice(0, 1)}
                        <span className="sr-only">
                          {WEEKDAY_SHORT[weekday]}
                          {scheduled ? ' (workout day)' : ' (no workout)'}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </CardBody>
          <CardFooter>
            <ButtonLink href="/schedule" variant="ghost" size="sm">
              <CalendarClock className="size-4" aria-hidden="true" />
              Manage schedule
            </ButtonLink>
          </CardFooter>
        </Card>

        <Card>
          <CardHeader
            as="h2"
            title="Needs attention"
            description="The groups your recent sessions have covered least"
          />
          <CardBody>
            <CoverageSnapshot scores={dashboard.neglected} />
            {dashboard.cardioLoad.explanation ? (
              <p className="mt-4 flex gap-2 text-xs text-muted-foreground">
                <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {dashboard.cardioLoad.explanation}
              </p>
            ) : null}
          </CardBody>
          <CardFooter>
            <ButtonLink href="/muscle-balance" variant="ghost" size="sm">
              See full muscle balance
            </ButtonLink>
          </CardFooter>
        </Card>
      </div>

      {/* ------------------------------------------------ recent history */}
      <Card>
        <CardHeader as="h2" title="Recent workouts" />
        <CardBody>
          {dashboard.recentWorkouts.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nothing logged yet. Your first session will show up here.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {dashboard.recentWorkouts.map((detail) => {
                const completed = detail.exercises.filter((e) => e.completed).length;
                return (
                  <li key={detail.session.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/workout/${detail.session.id}`}
                        className="block truncate text-sm font-medium hover:underline"
                      >
                        {detail.session.title}
                      </Link>
                      <p className="tabular text-xs text-muted-foreground">
                        {formatDateTime(detail.session.scheduledFor, user.timezone)} &middot;{' '}
                        {completed}/{detail.exercises.length} done
                        {detail.session.focusMuscleGroups.length > 0
                          ? ` · ${detail.session.focusMuscleGroups
                              .slice(0, 2)
                              .map((group) => MUSCLE_GROUP_LABELS[group])
                              .join(', ')}`
                          : ''}
                      </p>
                    </div>
                    <WorkoutStatusBadge status={detail.session.status} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
        <CardFooter>
          <ButtonLink href="/history" variant="ghost" size="sm">
            View full history
          </ButtonLink>
        </CardFooter>
      </Card>
    </div>
  );
}
