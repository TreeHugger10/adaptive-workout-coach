import { serverEnv } from '@/lib/env';
import type { NotificationChannel } from '@/types/domain';

/**
 * Notification delivery channels.
 *
 * The MVP ships the in-app centre plus a console email transport, and the
 * interface exists so that email, push and SMS can be added without touching
 * the scheduler. Nothing here requires a paid service for local development.
 *
 * `IN_APP` is a no-op dispatcher on purpose: the notification row *is* the
 * delivery, so marking it sent is what makes it visible.
 */

export interface OutboundNotification {
  readonly id: string;
  readonly channel: NotificationChannel;
  readonly title: string;
  readonly message: string;
  readonly recipientEmail: string;
  readonly recipientName: string | null;
}

export interface NotificationDispatcher {
  readonly channel: NotificationChannel;
  isConfigured(): boolean;
  send(notification: OutboundNotification): Promise<void>;
}

class InAppDispatcher implements NotificationDispatcher {
  readonly channel = 'IN_APP' as const;

  isConfigured(): boolean {
    return true;
  }

  async send(): Promise<void> {
    // The database row is the delivery mechanism; nothing to do.
  }
}

/**
 * Email via the server log.
 *
 * Deliberately not a real provider: it proves the abstraction and keeps local
 * development free. Swapping in Resend, SES or Postmark means implementing this
 * interface and registering it below.
 */
class ConsoleEmailDispatcher implements NotificationDispatcher {
  readonly channel = 'EMAIL' as const;

  isConfigured(): boolean {
    return serverEnv().EMAIL_TRANSPORT === 'console';
  }

  async send(notification: OutboundNotification): Promise<void> {
    const from = serverEnv().EMAIL_FROM ?? 'coach@adaptive-workout-coach.local';
    console.info(
      [
        '[email] (console transport - no message was actually sent)',
        `  from:    ${from}`,
        `  to:      ${notification.recipientEmail}`,
        `  subject: ${notification.title}`,
        `  body:    ${notification.message}`,
      ].join('\n'),
    );
  }
}

/** Placeholder dispatchers, present so the wiring is obvious and typed. */
class UnconfiguredDispatcher implements NotificationDispatcher {
  constructor(readonly channel: NotificationChannel) {}

  isConfigured(): boolean {
    return false;
  }

  async send(notification: OutboundNotification): Promise<void> {
    console.warn(
      `[notifications] ${this.channel} is not configured; skipped notification ${notification.id}`,
    );
  }
}

const dispatchers: Record<NotificationChannel, NotificationDispatcher> = {
  IN_APP: new InAppDispatcher(),
  EMAIL: new ConsoleEmailDispatcher(),
  PUSH: new UnconfiguredDispatcher('PUSH'),
  SMS: new UnconfiguredDispatcher('SMS'),
};

export function dispatcherFor(channel: NotificationChannel): NotificationDispatcher {
  return dispatchers[channel];
}

/**
 * Delivers one notification.
 *
 * Never throws: a failed reminder must not fail the scheduler tick or, worse,
 * roll back a workout that was generated successfully.
 */
export async function deliver(notification: OutboundNotification): Promise<boolean> {
  const dispatcher = dispatcherFor(notification.channel);
  if (!dispatcher.isConfigured()) return false;

  try {
    await dispatcher.send(notification);
    return true;
  } catch (error) {
    console.error(
      `[notifications] delivery failed for ${notification.id} on ${notification.channel}`,
      error instanceof Error ? error.message : error,
    );
    return false;
  }
}

/** Test seam: replaces a dispatcher so tests can assert on delivery. */
export function setDispatcherForTests(
  channel: NotificationChannel,
  dispatcher: NotificationDispatcher,
): void {
  dispatchers[channel] = dispatcher;
}
