import type { Metadata } from 'next';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import {
  NotificationList,
  type NotificationItem,
} from '@/features/notifications/notification-list';
import { formatDateTime } from '@/lib/time/format';
import { requireUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { listNotifications } from '@/server/services/notifications';

export const metadata: Metadata = { title: 'Notifications' };

export default async function NotificationsPage() {
  const user = await requireUser();
  const repos = await repositories();

  const notifications = await listNotifications(repos, user.id, 50);

  // A check-in is actionable only while its workout is genuinely unlogged.
  const items: NotificationItem[] = await Promise.all(
    notifications.map(async (notification) => {
      let actionable = false;
      if (notification.type === 'WORKOUT_FOLLOW_UP' && notification.workoutSessionId) {
        const detail = await repos.workouts.findById(notification.workoutSessionId);
        actionable = detail !== null && detail.session.status === 'PLANNED' && detail.log === null;
      }

      return {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        whenLabel: formatDateTime(
          notification.sentAt ?? notification.scheduledFor,
          user.timezone,
        ),
        read: notification.readAt !== null,
        workoutId: notification.workoutSessionId,
        actionable,
      };
    }),
  );

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
        <p className="text-sm text-muted-foreground">
          Workout reminders and 24-hour check-ins, delivered in the app.
        </p>
      </header>

      <Card>
        <CardBody>
          <NotificationList items={items} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader as="h2" title="Other channels" />
        <CardBody className="text-sm text-muted-foreground">
          <p>
            In-app notifications work out of the box. Email, push and SMS go through the same
            dispatcher interface, so adding one means implementing a single `send` method - no
            change to the scheduler. The bundled email transport writes to the server log, so
            local development needs no paid service.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
