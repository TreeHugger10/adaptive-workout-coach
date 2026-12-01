'use client';

import { Bell, CheckCheck } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { useAction } from '@/components/use-action';
import {
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from '@/server/actions/settings';
import { NOTIFICATION_TYPE_LABELS, type NotificationType } from '@/types/domain';

export interface NotificationItem {
  readonly id: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly message: string;
  readonly whenLabel: string;
  readonly read: boolean;
  readonly workoutId: string | null;
  /** True for a check-in whose workout is still unlogged. */
  readonly actionable: boolean;
}

function TypeBadge({ type }: { type: NotificationType }) {
  const tone =
    type === 'WORKOUT_FOLLOW_UP' ? 'warning' : type === 'WORKOUT_REMINDER' ? 'primary' : 'neutral';
  return <Badge tone={tone}>{NOTIFICATION_TYPE_LABELS[type]}</Badge>;
}

export function NotificationList({ items }: { items: readonly NotificationItem[] }) {
  const router = useRouter();
  const markRead = useAction(markNotificationReadAction);
  const markAll = useAction(markAllNotificationsReadAction);

  const unread = items.filter((item) => !item.read).length;

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Bell}
        title="Nothing here yet"
        description="Workout reminders and 24-hour check-ins will show up here once you have a schedule."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {unread === 0 ? 'All caught up' : `${unread} unread`}
        </p>
        {unread > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={markAll.pending}
            onClick={() => void markAll.run(undefined, () => router.refresh())}
          >
            <CheckCheck className="size-4" aria-hidden="true" />
            Mark all read
          </Button>
        ) : null}
      </div>

      <ul className="space-y-2">
        {items.map((item) => (
          <li
            key={item.id}
            className={
              item.read
                ? 'rounded-lg border border-border bg-card p-4'
                : 'rounded-lg border border-primary/35 bg-primary-muted/40 p-4'
            }
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {item.title}
                  <TypeBadge type={item.type} />
                  {item.read ? null : (
                    <span className="sr-only">(unread)</span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground">{item.message}</p>
                <p className="text-xs text-muted-foreground">{item.whenLabel}</p>
              </div>

              {item.read ? null : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={markRead.pending}
                  onClick={() => void markRead.run({ id: item.id }, () => router.refresh())}
                >
                  Mark read
                </Button>
              )}
            </div>

            {item.workoutId ? (
              <p className="mt-3">
                <Link
                  href={`/workout/${item.workoutId}`}
                  className="text-sm font-medium text-primary underline underline-offset-4"
                >
                  {item.actionable ? 'Log this workout' : 'View workout'}
                </Link>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
