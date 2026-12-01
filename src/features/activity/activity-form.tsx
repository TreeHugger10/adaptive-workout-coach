'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { useAction } from '@/components/use-action';
import { createActivityAction, deleteActivityAction } from '@/server/actions/settings';
import {
  ACTIVITY_INTENSITIES,
  ACTIVITY_INTENSITY_LABELS,
  ACTIVITY_TYPES,
  ACTIVITY_TYPE_LABELS,
  DISTANCE_UNITS,
  type ActivityIntensity,
  type ActivityType,
  type DistanceUnit,
} from '@/types/domain';

/**
 * Manual cardio logging.
 *
 * The date and time are entered as local wall-clock values and converted using
 * the user's stored timezone on the server, so "yesterday's run" lands on the
 * right day for the cardio calculation regardless of where the server is.
 */
export function ActivityForm({ defaultDate }: { defaultDate: string }) {
  const router = useRouter();
  const { run, pending, error, fieldErrors, reset } = useAction(createActivityAction);

  const [activityType, setActivityType] = useState<ActivityType>('run');
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState('07:00');
  const [durationMinutes, setDurationMinutes] = useState('40');
  const [distanceValue, setDistanceValue] = useState('');
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>('mi');
  const [intensity, setIntensity] = useState<ActivityIntensity>('easy');
  const [notes, setNotes] = useState('');

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void run(
          {
            activityType,
            date,
            time,
            durationMinutes: Number(durationMinutes),
            distanceValue: distanceValue ? Number(distanceValue) : null,
            distanceUnit,
            intensity,
            notes: notes.trim() || undefined,
          },
          () => {
            setDistanceValue('');
            setNotes('');
            reset();
            router.refresh();
          },
        );
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Activity" error={fieldErrors.activityType}>
          {(props) => (
            <Select
              {...props}
              value={activityType}
              onChange={(event) => setActivityType(event.currentTarget.value as ActivityType)}
            >
              {ACTIVITY_TYPES.map((type) => (
                <option key={type} value={type}>
                  {ACTIVITY_TYPE_LABELS[type]}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field label="Intensity" error={fieldErrors.intensity}>
          {(props) => (
            <Select
              {...props}
              value={intensity}
              onChange={(event) =>
                setIntensity(event.currentTarget.value as ActivityIntensity)
              }
            >
              {ACTIVITY_INTENSITIES.map((value) => (
                <option key={value} value={value}>
                  {ACTIVITY_INTENSITY_LABELS[value]}
                </option>
              ))}
            </Select>
          )}
        </Field>

        <Field label="Date" error={fieldErrors.date}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={date}
              required
              onChange={(event) => setDate(event.currentTarget.value)}
            />
          )}
        </Field>

        <Field label="Start time" error={fieldErrors.time}>
          {(props) => (
            <Input
              {...props}
              type="time"
              value={time}
              required
              onChange={(event) => setTime(event.currentTarget.value)}
            />
          )}
        </Field>

        <Field label="Duration (minutes)" error={fieldErrors.durationMinutes}>
          {(props) => (
            <Input
              {...props}
              type="number"
              min={1}
              max={1440}
              inputMode="numeric"
              value={durationMinutes}
              required
              onChange={(event) => setDurationMinutes(event.currentTarget.value)}
            />
          )}
        </Field>

        <Field
          label="Distance"
          hint="Optional"
          error={fieldErrors.distanceValue}
        >
          {(props) => (
            <div className="flex gap-2">
              <Input
                {...props}
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={distanceValue}
                placeholder="5"
                onChange={(event) => setDistanceValue(event.currentTarget.value)}
              />
              <Select
                value={distanceUnit}
                aria-label="Distance unit"
                className="w-24"
                onChange={(event) => setDistanceUnit(event.currentTarget.value as DistanceUnit)}
              >
                {DISTANCE_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </Field>
      </div>

      <Field label="Notes" hint="Optional" error={fieldErrors.notes}>
        {(props) => (
          <Textarea
            {...props}
            value={notes}
            maxLength={500}
            placeholder="Intervals, hills, how the legs felt."
            onChange={(event) => setNotes(event.currentTarget.value)}
          />
        )}
      </Field>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      <Button type="submit" disabled={pending}>
        <Plus className="size-4" aria-hidden="true" />
        {pending ? 'Saving...' : 'Log activity'}
      </Button>
    </form>
  );
}

export function DeleteActivityButton({ id, label }: { id: string; label: string }) {
  const router = useRouter();
  const { run, pending } = useAction(deleteActivityAction);
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setConfirming(true)}
        title={`Delete ${label}`}
      >
        <Trash2 className="size-4" aria-hidden="true" />
        <span className="sr-only">Delete {label}</span>
      </Button>
    );
  }

  return (
    <span className="flex items-center gap-2">
      <Button
        variant="danger"
        size="sm"
        disabled={pending}
        onClick={() => void run({ id }, () => router.refresh())}
      >
        Delete
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setConfirming(false)}>
        Cancel
      </Button>
    </span>
  );
}
