import { describe, expect, it } from 'vitest';
import {
  addZonedDays,
  formatLocalTime,
  isSameZonedDay,
  isValidTimeZone,
  nextOccurrence,
  occurrencesBetween,
  parseLocalTime,
  startOfZonedDay,
  toZonedParts,
  zonedDayDifference,
  zonedTimeToUtc,
  zoneOffsetMs,
} from '@/lib/time/zoned';

const NY = 'America/New_York';
const TOKYO = 'Asia/Tokyo';

describe('isValidTimeZone', () => {
  it('accepts IANA zones and rejects nonsense', () => {
    expect(isValidTimeZone(NY)).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('toZonedParts', () => {
  it('converts a UTC instant to local wall-clock parts', () => {
    // 2026-03-16T17:00Z is 13:00 in New York (EDT, UTC-4).
    const parts = toZonedParts(new Date('2026-03-16T17:00:00.000Z'), NY);
    expect(parts).toMatchObject({ year: 2026, month: 3, day: 16, hour: 13, minute: 0, weekday: 1 });
  });

  it('handles a zone ahead of UTC crossing the date line', () => {
    const parts = toZonedParts(new Date('2026-03-16T20:00:00.000Z'), TOKYO);
    expect(parts).toMatchObject({ year: 2026, month: 3, day: 17, hour: 5, weekday: 2 });
  });
});

describe('zoneOffsetMs', () => {
  it('reports the offset including daylight saving', () => {
    const winter = zoneOffsetMs(new Date('2026-01-15T12:00:00.000Z'), NY);
    const summer = zoneOffsetMs(new Date('2026-07-15T12:00:00.000Z'), NY);

    expect(winter).toBe(-5 * 3_600_000);
    expect(summer).toBe(-4 * 3_600_000);
  });
});

describe('zonedTimeToUtc', () => {
  it('round-trips a wall-clock time', () => {
    const instant = zonedTimeToUtc(NY, { year: 2026, month: 3, day: 16, hour: 16, minute: 30 });
    expect(instant.toISOString()).toBe('2026-03-16T20:30:00.000Z');

    const parts = toZonedParts(instant, NY);
    expect(parts).toMatchObject({ hour: 16, minute: 30, day: 16 });
  });

  it('keeps a wall-clock time stable across a DST boundary', () => {
    // US DST starts 2026-03-08. 16:30 local should stay 16:30 local on both sides.
    const before = zonedTimeToUtc(NY, { year: 2026, month: 3, day: 1, hour: 16, minute: 30 });
    const after = zonedTimeToUtc(NY, { year: 2026, month: 3, day: 15, hour: 16, minute: 30 });

    expect(toZonedParts(before, NY).hour).toBe(16);
    expect(toZonedParts(after, NY).hour).toBe(16);
    // Different UTC offsets, same local time.
    expect(before.getUTCHours()).not.toBe(after.getUTCHours());
  });

  it('resolves a non-existent wall clock to a real instant', () => {
    // 02:30 on 2026-03-08 does not exist in New York; it must still yield a Date.
    const instant = zonedTimeToUtc(NY, { year: 2026, month: 3, day: 8, hour: 2, minute: 30 });
    expect(Number.isNaN(instant.getTime())).toBe(false);
    expect(instant.toISOString()).toMatch(/^2026-03-08/);
  });
});

describe('startOfZonedDay', () => {
  it('finds local midnight, not UTC midnight', () => {
    const start = startOfZonedDay(new Date('2026-03-16T03:00:00.000Z'), NY);
    // 03:00Z on the 16th is 23:00 on the 15th in New York.
    expect(toZonedParts(start, NY)).toMatchObject({ day: 15, hour: 0, minute: 0 });
  });
});

describe('addZonedDays', () => {
  it('preserves the local time of day across DST', () => {
    const start = zonedTimeToUtc(NY, { year: 2026, month: 3, day: 6, hour: 16, minute: 30 });
    const later = addZonedDays(start, NY, 7);

    expect(toZonedParts(later, NY)).toMatchObject({ day: 13, hour: 16, minute: 30 });
    // A naive +7*24h would land at 15:30 local.
    expect(later.getTime() - start.getTime()).not.toBe(7 * 86_400_000);
  });

  it('subtracts days as well', () => {
    const start = zonedTimeToUtc(NY, { year: 2026, month: 3, day: 16, hour: 9, minute: 0 });
    expect(toZonedParts(addZonedDays(start, NY, -2), NY)).toMatchObject({ day: 14, hour: 9 });
  });
});

describe('zonedDayDifference and isSameZonedDay', () => {
  it('counts whole local days', () => {
    const a = new Date('2026-03-16T23:00:00.000Z'); // 19:00 Mar 16 in NY
    const b = new Date('2026-03-17T03:00:00.000Z'); // 23:00 Mar 16 in NY

    expect(zonedDayDifference(a, b, NY)).toBe(0);
    expect(isSameZonedDay(a, b, NY)).toBe(true);
    expect(zonedDayDifference(a, b, 'UTC')).toBe(1);
  });

  it('is signed', () => {
    const a = new Date('2026-03-16T17:00:00.000Z');
    const b = new Date('2026-03-19T17:00:00.000Z');
    expect(zonedDayDifference(a, b, NY)).toBe(3);
    expect(zonedDayDifference(b, a, NY)).toBe(-3);
  });
});

describe('parseLocalTime and formatLocalTime', () => {
  it('parses HH:MM', () => {
    expect(parseLocalTime('16:30')).toEqual({ hour: 16, minute: 30 });
    expect(parseLocalTime('07:05')).toEqual({ hour: 7, minute: 5 });
    expect(parseLocalTime(' 9:00 ')).toEqual({ hour: 9, minute: 0 });
  });

  it('rejects malformed or out-of-range values', () => {
    expect(() => parseLocalTime('24:00')).toThrow();
    expect(() => parseLocalTime('12:60')).toThrow();
    expect(() => parseLocalTime('noon')).toThrow();
    expect(() => parseLocalTime('1630')).toThrow();
  });

  it('formats back to a zero-padded string', () => {
    expect(formatLocalTime(7, 5)).toBe('07:05');
    expect(formatLocalTime(16, 30)).toBe('16:30');
  });
});

describe('nextOccurrence', () => {
  // 2026-03-16T17:00Z is Monday 13:00 in New York.
  const monday1300 = new Date('2026-03-16T17:00:00.000Z');

  it('finds later today when the time has not passed', () => {
    const next = nextOccurrence(monday1300, NY, 1, '16:30');
    expect(toZonedParts(next, NY)).toMatchObject({ day: 16, hour: 16, minute: 30 });
  });

  it('rolls to next week when today has already passed', () => {
    const next = nextOccurrence(monday1300, NY, 1, '09:00');
    expect(toZonedParts(next, NY)).toMatchObject({ day: 23, hour: 9, weekday: 1 });
  });

  it('finds the next matching weekday', () => {
    const next = nextOccurrence(monday1300, NY, 4, '16:30');
    expect(toZonedParts(next, NY)).toMatchObject({ day: 19, weekday: 4, hour: 16 });
  });

  it('treats a slot exactly at the cursor as due now', () => {
    const next = nextOccurrence(monday1300, NY, 1, '13:00');
    expect(next.getTime()).toBe(monday1300.getTime());
  });
});

describe('occurrencesBetween', () => {
  it('lists every weekly slot inside the range', () => {
    const from = new Date('2026-03-16T00:00:00.000Z');
    const until = new Date('2026-04-14T00:00:00.000Z');
    const results = occurrencesBetween(from, until, NY, 1, '16:30');

    // Mondays 16, 23, 30 March and 6, 13 April.
    expect(results).toHaveLength(5);
    expect(results[0]!.toISOString()).toBe('2026-03-16T20:30:00.000Z');
    for (const result of results) {
      expect(toZonedParts(result, NY).weekday).toBe(1);
      expect(toZonedParts(result, NY).hour).toBe(16);
    }
  });

  it('returns nothing when the range is empty or inverted', () => {
    const from = new Date('2026-03-16T00:00:00.000Z');
    expect(occurrencesBetween(from, from, NY, 1, '16:30')).toEqual([]);
    expect(
      occurrencesBetween(from, new Date('2026-03-01T00:00:00.000Z'), NY, 1, '16:30'),
    ).toEqual([]);
  });

  it('is bounded by maxResults', () => {
    const from = new Date('2026-01-01T00:00:00.000Z');
    const until = new Date('2030-01-01T00:00:00.000Z');
    expect(occurrencesBetween(from, until, NY, 1, '16:30', 5)).toHaveLength(5);
  });
});
