import { Activity as ActivityIcon } from 'lucide-react';
import type { Metadata } from 'next';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { ActivityForm, DeleteActivityButton } from '@/features/activity/activity-form';
import { formatDateTime, formatDistance, formatDuration } from '@/lib/time/format';
import { toZonedParts } from '@/lib/time/zoned';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { currentCardioLoad, listActivities } from '@/server/services/activities';
import { ACTIVITY_INTENSITY_LABELS, ACTIVITY_TYPE_LABELS } from '@/types/domain';

export const metadata: Metadata = { title: 'Activity' };

export default async function ActivityPage() {
  const user = await requireUser();
  const repos = await repositories();
  const now = new Date();

  const [activities, cardioLoad] = await Promise.all([
    listActivities(repos, user.id),
    currentCardioLoad(repos, user.id, now),
  ]);

  // Default the date field to the user's today, not the server's.
  const today = toZonedParts(now, user.timezone);
  const defaultDate = `${today.year}-${String(today.month).padStart(2, '0')}-${String(
    today.day,
  ).padStart(2, '0')}`;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
        <p className="text-sm text-muted-foreground">
          Runs, walks and other cardio. This feeds straight into how your next strength session is
          built.
        </p>
      </header>

      {cardioLoad.explanation ? (
        <Alert tone="info" title="Affecting your next workout">
          {cardioLoad.explanation}
        </Alert>
      ) : null}

      <Card>
        <CardHeader as="h2" title="Log an activity" />
        <CardBody>
          <ActivityForm defaultDate={defaultDate} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          as="h2"
          title="Recent activity"
          description={`${activities.length} logged in the last 60 days`}
        />
        <CardBody>
          {activities.length === 0 ? (
            <EmptyState
              icon={ActivityIcon}
              title="No activity logged"
              description="Add a run or a walk and your strength sessions will take it into account."
            />
          ) : (
            <ul className="divide-y divide-border">
              {activities.map((activity) => {
                const distance = formatDistance(activity.distanceValue, activity.distanceUnit);
                const label = `${ACTIVITY_TYPE_LABELS[activity.activityType]} on ${formatDateTime(
                  activity.occurredAt,
                  user.timezone,
                )}`;

                return (
                  <li key={activity.id} className="flex items-start gap-3 py-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {ACTIVITY_TYPE_LABELS[activity.activityType]}
                        <Badge tone="outline">
                          {ACTIVITY_INTENSITY_LABELS[activity.intensity]}
                        </Badge>
                      </p>
                      <p className="tabular text-xs text-muted-foreground">
                        {formatDateTime(activity.occurredAt, user.timezone)} &middot;{' '}
                        {formatDuration(activity.durationMinutes)}
                        {distance ? ` · ${distance}` : ''}
                      </p>
                      {activity.notes ? (
                        <p className="text-xs text-muted-foreground">{activity.notes}</p>
                      ) : null}
                    </div>
                    <DeleteActivityButton id={activity.id} label={label} />
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="Future integrations" />
        <CardBody className="text-sm text-muted-foreground">
          <p>
            Activity is entered by hand for now. The engine reads it through one small interface, so
            an Apple Health, Fitbit or Garmin import would populate the same records without any
            change to how workouts are built.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
