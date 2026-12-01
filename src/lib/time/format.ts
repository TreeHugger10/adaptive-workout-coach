import { zonedDayDifference } from './zoned';

/**
 * Display formatting.
 *
 * All formatting is explicitly timezone-aware. The alternative - letting the
 * browser format a UTC instant in its own zone - would show a travelling user
 * the wrong day for their own workout, which is exactly the class of bug this
 * app cannot afford.
 */

const cache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(options)}`;
  let found = cache.get(key);
  if (!found) {
    found = new Intl.DateTimeFormat('en-GB', { timeZone, ...options });
    cache.set(key, found);
  }
  return found;
}

export function formatDate(date: Date, timeZone: string): string {
  return formatter(timeZone, { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
}

export function formatFullDate(date: Date, timeZone: string): string {
  return formatter(timeZone, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatTime(date: Date, timeZone: string): string {
  return formatter(timeZone, { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

export function formatDateTime(date: Date, timeZone: string): string {
  return `${formatDate(date, timeZone)}, ${formatTime(date, timeZone)}`;
}

/**
 * "Today", "Yesterday", "In 3 days", or a date.
 *
 * Based on whole *local* days, so a 23:30 session is "today" rather than
 * "yesterday" because of a UTC rollover.
 */
export function formatRelativeDay(date: Date, timeZone: string, now = new Date()): string {
  const difference = zonedDayDifference(now, date, timeZone);

  if (difference === 0) return 'Today';
  if (difference === 1) return 'Tomorrow';
  if (difference === -1) return 'Yesterday';
  if (difference > 1 && difference < 7) return `In ${difference} days`;
  if (difference < -1 && difference > -7) return `${Math.abs(difference)} days ago`;

  return formatDate(date, timeZone);
}

/** A 24-hour "HH:MM" string rendered for display. */
export function formatLocalTimeLabel(localTime: string): string {
  return localTime;
}

export function formatDistance(value: number | null, unit: string | null): string | null {
  if (value === null || unit === null) return null;
  const rounded = Math.round(value * 100) / 100;
  return `${rounded} ${unit}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}
