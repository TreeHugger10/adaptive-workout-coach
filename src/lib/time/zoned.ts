import type { Weekday } from '@/types/domain';

/**
 * Timezone-aware date maths, built on `Intl.DateTimeFormat` only.
 *
 * Scheduling is the part of this app most likely to be quietly wrong, so it is
 * kept dependency-free, pure and fully unit-tested. Everything stored in the
 * database is a UTC instant; the user's IANA timezone is applied at the edges.
 */

export interface ZonedParts {
  readonly year: number;
  /** 1-12. */
  readonly month: number;
  /** 1-31. */
  readonly day: number;
  /** 0-23. */
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly weekday: Weekday;
}

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let found = formatterCache.get(timeZone);
  if (!found) {
    found = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    formatterCache.set(timeZone, found);
  }
  return found;
}

const WEEKDAY_INDEX: Record<string, Weekday> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** True when `timeZone` is an IANA zone this runtime understands. */
export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Breaks a UTC instant into wall-clock parts in `timeZone`. */
export function toZonedParts(instant: Date, timeZone: string): ZonedParts {
  const parts = formatter(timeZone).formatToParts(instant);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') lookup[part.type] = part.value;
  }

  const weekday = WEEKDAY_INDEX[lookup.weekday ?? 'Sun'] ?? 0;

  return {
    year: Number(lookup.year),
    month: Number(lookup.month),
    day: Number(lookup.day),
    hour: Number(lookup.hour),
    minute: Number(lookup.minute),
    second: Number(lookup.second),
    weekday,
  };
}

/** Offset of `timeZone` from UTC at `instant`, in milliseconds (east positive). */
export function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = toZonedParts(instant, timeZone);
  const asIfUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  // Millisecond component is not formatted, so compare on whole seconds.
  return asIfUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Converts a wall-clock time in `timeZone` to a UTC instant.
 *
 * Two passes are needed because the offset depends on the instant we are trying
 * to find. Around a DST transition a wall-clock time can be ambiguous (occurs
 * twice) or non-existent (skipped); this resolves to the first valid instant at
 * or after the requested wall clock, which is the behaviour a user expects from
 * a recurring reminder.
 */
export function zonedTimeToUtc(
  timeZone: string,
  parts: { year: number; month: number; day: number; hour?: number; minute?: number },
): Date {
  const naive = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour ?? 0,
    parts.minute ?? 0,
    0,
  );

  const firstGuess = naive - zoneOffsetMs(new Date(naive), timeZone);
  const refinedOffset = zoneOffsetMs(new Date(firstGuess), timeZone);
  const second = naive - refinedOffset;

  // If the wall clock was skipped by a forward transition the two candidates
  // disagree; the later instant is the one that actually exists.
  return new Date(Math.max(firstGuess, second));
}

/** Midnight at the start of the local day containing `instant`. */
export function startOfZonedDay(instant: Date, timeZone: string): Date {
  const parts = toZonedParts(instant, timeZone);
  return zonedTimeToUtc(timeZone, {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: 0,
    minute: 0,
  });
}

/** Adds whole days in wall-clock terms, so DST does not shift the time of day. */
export function addZonedDays(instant: Date, timeZone: string, days: number): Date {
  const parts = toZonedParts(instant, timeZone);
  const shifted = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return zonedTimeToUtc(timeZone, {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: parts.hour,
    minute: parts.minute,
  });
}

/** Whole local days between the two instants (positive when `b` is later). */
export function zonedDayDifference(a: Date, b: Date, timeZone: string): number {
  const startA = startOfZonedDay(a, timeZone).getTime();
  const startB = startOfZonedDay(b, timeZone).getTime();
  return Math.round((startB - startA) / DAY_MS);
}

export function isSameZonedDay(a: Date, b: Date, timeZone: string): boolean {
  return zonedDayDifference(a, b, timeZone) === 0;
}

/** Parses `"HH:MM"` into its components, rejecting anything else. */
export function parseLocalTime(value: string): { hour: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) throw new Error(`Invalid local time: ${value}`);
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new Error(`Invalid local time: ${value}`);
  return { hour, minute };
}

export function formatLocalTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * The next instant at or after `from` matching `weekday` and `localTime` in
 * `timeZone`. Used to turn a recurring schedule row into concrete sessions.
 */
export function nextOccurrence(
  from: Date,
  timeZone: string,
  weekday: Weekday,
  localTime: string,
): Date {
  const { hour, minute } = parseLocalTime(localTime);
  const today = toZonedParts(from, timeZone);
  const dayDelta = (weekday - today.weekday + 7) % 7;

  for (const offset of [dayDelta, dayDelta + 7]) {
    const base = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    const candidate = zonedTimeToUtc(timeZone, {
      year: base.getUTCFullYear(),
      month: base.getUTCMonth() + 1,
      day: base.getUTCDate(),
      hour,
      minute,
    });
    if (candidate.getTime() >= from.getTime()) return candidate;
  }

  // Unreachable: one of the two candidates is always in the future.
  throw new Error('Could not resolve next occurrence');
}

/**
 * Every occurrence of a weekly slot inside `[from, until)`, oldest first.
 * Bounded so a malformed range cannot spin.
 */
export function occurrencesBetween(
  from: Date,
  until: Date,
  timeZone: string,
  weekday: Weekday,
  localTime: string,
  maxResults = 64,
): Date[] {
  const results: Date[] = [];
  let cursor = from;

  while (results.length < maxResults) {
    const next = nextOccurrence(cursor, timeZone, weekday, localTime);
    if (next.getTime() >= until.getTime()) break;
    results.push(next);
    cursor = new Date(next.getTime() + MINUTE_MS);
  }

  return results;
}
