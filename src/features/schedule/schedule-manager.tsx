'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Alert, EmptyState } from '@/components/ui/feedback';
import { Field, Select, Input } from '@/components/ui/form';
import { useAction } from '@/components/use-action';
import {
  addScheduleAction,
  deleteScheduleAction,
  updateScheduleAction,
} from '@/server/actions/settings';
import { WEEKDAYS, WEEKDAY_LABELS, type Weekday } from '@/types/domain';

/**
 * Recurring workout days.
 *
 * Each row can be re-timed, disabled or removed. Disabling is offered
 * separately from deleting because pausing a workout day for a few weeks is a
 * different intent from giving it up, and losing the row would lose the
 * history of what you had set.
 */

export interface ScheduleRow {
  readonly id: string;
  readonly weekday: Weekday;
  readonly localTime: string;
  readonly enabled: boolean;
  readonly nextOccurrence: string | null;
}

function Row({
  row,
  nextLabel,
  onChanged,
}: {
  row: ScheduleRow;
  nextLabel: string | null;
  onChanged: () => void;
}) {
  const update = useAction(updateScheduleAction);
  const remove = useAction(deleteScheduleAction);
  const [time, setTime] = useState(row.localTime);
  const [confirming, setConfirming] = useState(false);

  const pending = update.pending || remove.pending;

  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-border py-3 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{WEEKDAY_LABELS[row.weekday]}</p>
        <p className="text-xs text-muted-foreground">
          {row.enabled ? (nextLabel ? `Next: ${nextLabel}` : 'Enabled') : 'Disabled'}
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <span className="sr-only">Time for {WEEKDAY_LABELS[row.weekday]}</span>
        <Input
          type="time"
          value={time}
          disabled={pending}
          className="w-32"
          onChange={(event) => setTime(event.currentTarget.value)}
          onBlur={() => {
            if (time === row.localTime || !time) return;
            void update.run({ id: row.id, localTime: time }, onChanged);
          }}
        />
      </label>

      <Button
        variant="outline"
        size="sm"
        disabled={pending}
        aria-pressed={row.enabled}
        onClick={() => void update.run({ id: row.id, enabled: !row.enabled }, onChanged)}
      >
        {row.enabled ? 'Disable' : 'Enable'}
      </Button>

      {confirming ? (
        <span className="flex items-center gap-2">
          <Button
            variant="danger"
            size="sm"
            disabled={pending}
            onClick={() => void remove.run({ id: row.id }, onChanged)}
          >
            Remove
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </span>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          disabled={pending}
          onClick={() => setConfirming(true)}
          title={`Remove ${WEEKDAY_LABELS[row.weekday]}`}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          <span className="sr-only">Remove {WEEKDAY_LABELS[row.weekday]}</span>
        </Button>
      )}

      {update.error || remove.error ? (
        <p className="w-full text-xs text-danger">{update.error ?? remove.error}</p>
      ) : null}
    </li>
  );
}

export function ScheduleManager({
  rows,
  nextLabels,
}: {
  rows: readonly ScheduleRow[];
  nextLabels: Readonly<Record<string, string | null>>;
}) {
  const router = useRouter();
  const add = useAction(addScheduleAction);
  const [weekday, setWeekday] = useState<string>('1');
  const [localTime, setLocalTime] = useState('17:00');

  const refresh = () => router.refresh();

  return (
    <div className="space-y-6">
      {rows.length === 0 ? (
        <EmptyState
          title="No workout days yet"
          description="Add the days and times you want workouts generated and reminders delivered."
        />
      ) : (
        <ul>
          {rows.map((row) => (
            <Row
              key={row.id}
              row={row}
              nextLabel={nextLabels[row.id] ?? null}
              onChanged={refresh}
            />
          ))}
        </ul>
      )}

      <form
        className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-[1fr_auto_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          void add.run(
            { weekday: Number(weekday) as Weekday, localTime, enabled: true },
            refresh,
          );
        }}
      >
        <Field label="Day" error={add.fieldErrors.weekday}>
          {(props) => (
            <Select
              {...props}
              value={weekday}
              onChange={(event) => setWeekday(event.currentTarget.value)}
            >
              {WEEKDAYS.map((day) => (
                <option key={day} value={day}>
                  {WEEKDAY_LABELS[day]}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field label="Time" error={add.fieldErrors.localTime}>
          {(props) => (
            <Input
              {...props}
              type="time"
              value={localTime}
              required
              className="w-32"
              onChange={(event) => setLocalTime(event.currentTarget.value)}
            />
          )}
        </Field>

        <Button type="submit" disabled={add.pending}>
          <Plus className="size-4" aria-hidden="true" />
          {add.pending ? 'Adding...' : 'Add workout day'}
        </Button>

        {add.error ? (
          <div className="sm:col-span-3">
            <Alert tone="danger">{add.error}</Alert>
          </div>
        ) : null}
      </form>

      <div className="flex flex-wrap gap-2 text-xs">
        <Badge tone="outline">Times are in your timezone</Badge>
        <Badge tone="outline">Workouts are generated ahead of time</Badge>
        <Badge tone="outline">Follow-up 24 hours after each session</Badge>
      </div>
    </div>
  );
}
