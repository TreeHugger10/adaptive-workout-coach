import type { Metadata } from 'next';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { ScheduleManager, type ScheduleRow } from '@/features/schedule/schedule-manager';
import { FOLLOW_UP_DELAY_HOURS } from '@/lib/scheduling/followup';
import { GENERATION_LEAD_HOURS } from '@/lib/scheduling/slots';
import { formatDateTime } from '@/lib/time/format';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { frequencyMismatch, listSchedules } from '@/server/services/schedules';

export const metadata: Metadata = { title: 'Schedule' };

export default async function SchedulePage() {
  const user = await requireUser();
  const repos = await repositories();
  const now = new Date();

  const [schedules, profile] = await Promise.all([
    listSchedules(repos, user.id, now),
    repos.users.getProfile(user.id),
  ]);

  const rows: ScheduleRow[] = schedules.map((schedule) => ({
    id: schedule.id,
    weekday: schedule.weekday,
    localTime: schedule.localTime,
    enabled: schedule.enabled,
    nextOccurrence: schedule.nextOccurrence?.toISOString() ?? null,
  }));

  const nextLabels = Object.fromEntries(
    schedules.map((schedule) => [
      schedule.id,
      schedule.nextOccurrence ? formatDateTime(schedule.nextOccurrence, user.timezone) : null,
    ]),
  );

  const mismatch = profile ? frequencyMismatch(schedules, profile.weeklyFrequency) : null;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Schedule</h1>
        <p className="text-sm text-muted-foreground">
          Recurring workout days. Times are interpreted in your timezone ({user.timezone}).
        </p>
      </header>

      {mismatch ? <Alert tone="info">{mismatch}</Alert> : null}

      <Card>
        <CardHeader as="h2" title="Workout days" />
        <CardBody>
          <ScheduleManager rows={rows} nextLabels={nextLabels} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="How scheduling works" />
        <CardBody className="space-y-2 text-sm text-muted-foreground">
          <p>
            A background scheduler runs on a fixed interval. For each enabled workout day it
            generates the session up to {GENERATION_LEAD_HOURS} hours ahead, so today&rsquo;s
            workout is already waiting when you open the app.
          </p>
          <p>
            Creating a workout also queues two notifications: a reminder at the scheduled time, and
            a check-in {FOLLOW_UP_DELAY_HOURS} hours later. Logging the workout cancels the
            check-in, so you are only asked about sessions you have not recorded.
          </p>
          <p>
            None of this depends on an AI model remembering to come back. The queue lives in the
            database and the scheduler is deterministic and safe to re-run.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
