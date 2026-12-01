import type { WorkoutStatus } from '@/types/domain';

/**
 * The 24-hour follow-up rule.
 *
 * Pure functions only. Nothing here reads a clock or a database: `now` is always
 * passed in, which is what makes the rule testable without waiting a day.
 *
 * The lifecycle is:
 *
 *   workout created  -> follow-up queued for scheduledFor + 24h
 *   workout logged   -> follow-up cancelled (never sent)
 *   24h with no log  -> follow-up sent: "How did your workout go yesterday?"
 *
 * Cancellation happens at log time *and* is re-checked at send time, so a race
 * between the scheduler tick and the user logging cannot produce a check-in for
 * a workout that has already been recorded.
 */

export const FOLLOW_UP_DELAY_HOURS = 24;
const FOLLOW_UP_DELAY_MS = FOLLOW_UP_DELAY_HOURS * 3_600_000;

/** When the check-in for a workout scheduled at `scheduledFor` should fire. */
export function followUpTime(scheduledFor: Date): Date {
  return new Date(scheduledFor.getTime() + FOLLOW_UP_DELAY_MS);
}

/** A workout in any of these states has been dealt with; no check-in is needed. */
export function isResolved(status: WorkoutStatus): boolean {
  return status !== 'PLANNED';
}

export interface FollowUpState {
  readonly status: WorkoutStatus;
  readonly hasLog: boolean;
  readonly scheduledFor: Date;
  readonly followUpSentAt?: Date | null;
  readonly followUpCancelledAt?: Date | null;
}

/**
 * Whether a queued check-in should actually be delivered at `now`.
 *
 * Deliberately conservative: anything already sent, already cancelled, already
 * logged, or not yet due returns false.
 */
export function isFollowUpDue(state: FollowUpState, now: Date): boolean {
  if (state.followUpSentAt) return false;
  if (state.followUpCancelledAt) return false;
  if (state.hasLog) return false;
  if (isResolved(state.status)) return false;
  return now.getTime() >= followUpTime(state.scheduledFor).getTime();
}

/** Whether a queued check-in should be suppressed rather than delivered. */
export function shouldCancelFollowUp(state: FollowUpState): boolean {
  if (state.followUpSentAt) return false;
  if (state.followUpCancelledAt) return false;
  return state.hasLog || isResolved(state.status);
}

export const FOLLOW_UP_TITLE = 'How did your workout go?';

export function followUpMessage(workoutTitle: string): string {
  return `You had "${workoutTitle}" scheduled yesterday and it is not logged yet. Let us know what you managed - partial sessions and rest days both count as information.`;
}

export const REMINDER_TITLE = 'Workout ready';

export function reminderMessage(workoutTitle: string, poolSize: number, targetMin: number): string {
  return `${workoutTitle} is ready: ${poolSize} options, pick about ${targetMin} or more.`;
}
