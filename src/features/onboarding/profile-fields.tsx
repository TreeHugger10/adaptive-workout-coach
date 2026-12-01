'use client';

import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Field, Fieldset, Input, OptionCard, OptionGrid, Select, Textarea } from '@/components/ui/form';
import type { CardioPatternInput } from '@/lib/validation/domain';
import {
  ACTIVITY_TYPES,
  ACTIVITY_TYPE_LABELS,
  DISTANCE_UNITS,
  EQUIPMENT_LABELS,
  EQUIPMENT_TYPES,
  SESSION_MINUTES,
  TRAINING_GOALS,
  TRAINING_GOAL_LABELS,
  WEEKDAYS,
  WEEKDAY_LABELS,
  WORKOUT_STYLES,
  WORKOUT_STYLE_LABELS,
  type ActivityType,
  type DistanceUnit,
  type EquipmentType,
  type TrainingGoal,
  type Weekday,
  type WorkoutStyle,
} from '@/types/domain';

/**
 * The profile question set, shared by onboarding and settings.
 *
 * One definition of each question means the two screens cannot drift apart, and
 * a new preference only has to be added once.
 */

export interface ExerciseOption {
  readonly slug: string;
  readonly name: string;
  readonly category: string;
}

export interface ProfileFormState {
  name: string;
  timezone: string;
  equipment: EquipmentType[];
  goals: TrainingGoal[];
  weeklyFrequency: number;
  workoutDays: Weekday[];
  workoutTime: string;
  sessionMinutes: number;
  workoutStyle: WorkoutStyle;
  dislikedExercises: string[];
  cannotDoExercises: string[];
  avoidEquipment: EquipmentType[];
  limitations: string;
  substitutions: string;
  runs: boolean;
  cardio: CardioPatternInput;
  notes: string;
}

export const EMPTY_CARDIO: CardioPatternInput = {
  runDays: [],
  weeklyDistance: null,
  distanceUnit: 'mi',
  trainingGoal: null,
  recentRaces: null,
  cardioTypes: [],
};

export function defaultProfileFormState(timezone: string): ProfileFormState {
  return {
    name: '',
    timezone,
    equipment: ['bodyweight'],
    goals: ['general_fitness'],
    weeklyFrequency: 3,
    workoutDays: [1, 3, 5],
    workoutTime: '17:00',
    sessionMinutes: 45,
    workoutStyle: 'flexible_pool',
    dislikedExercises: [],
    cannotDoExercises: [],
    avoidEquipment: [],
    limitations: '',
    substitutions: '',
    runs: false,
    cardio: EMPTY_CARDIO,
    notes: '',
  };
}

function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export type Patch = (changes: Partial<ProfileFormState>) => void;

/** Equipment the engine never uses for strength selection. */
const CARDIO_MACHINES: readonly EquipmentType[] = ['treadmill', 'stationary_bike', 'elliptical'];

export function EquipmentFieldset({
  state,
  patch,
  error,
}: {
  state: ProfileFormState;
  patch: Patch;
  error?: string;
}) {
  return (
    <Fieldset
      legend="What equipment do you have regular access to?"
      hint="Pick everything that applies. Workouts will only ever use what you select here."
      error={error}
    >
      <OptionGrid>
        {EQUIPMENT_TYPES.map((item) => (
          <OptionCard
            key={item}
            label={EQUIPMENT_LABELS[item]}
            description={CARDIO_MACHINES.includes(item) ? 'Cardio only' : undefined}
            checked={state.equipment.includes(item)}
            onChange={() => patch({ equipment: toggle(state.equipment, item) })}
          />
        ))}
      </OptionGrid>
    </Fieldset>
  );
}

export function GoalsFieldset({
  state,
  patch,
  error,
}: {
  state: ProfileFormState;
  patch: Patch;
  error?: string;
}) {
  return (
    <Fieldset legend="What are you training for?" hint="Pick as many as apply." error={error}>
      <OptionGrid>
        {TRAINING_GOALS.map((goal) => (
          <OptionCard
            key={goal}
            label={TRAINING_GOAL_LABELS[goal]}
            checked={state.goals.includes(goal)}
            onChange={() => patch({ goals: toggle(state.goals, goal) })}
          />
        ))}
      </OptionGrid>
    </Fieldset>
  );
}

export function SessionFieldset({
  state,
  patch,
  errors = {},
}: {
  state: ProfileFormState;
  patch: Patch;
  errors?: Record<string, string>;
}) {
  return (
    <div className="space-y-5">
      <Field
        label="How often do you want strength workouts?"
        error={errors.weeklyFrequency}
      >
        {(props) => (
          <Select
            {...props}
            value={state.weeklyFrequency}
            onChange={(event) => patch({ weeklyFrequency: Number(event.currentTarget.value) })}
          >
            {[1, 2, 3, 4, 5, 6, 7].map((value) => (
              <option key={value} value={value}>
                {value} day{value === 1 ? '' : 's'} / week
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Field label="How long is a typical session?" error={errors.sessionMinutes}>
        {(props) => (
          <Select
            {...props}
            value={state.sessionMinutes}
            onChange={(event) => patch({ sessionMinutes: Number(event.currentTarget.value) })}
          >
            {SESSION_MINUTES.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes === 75 ? '75+ minutes' : `${minutes} minutes`}
              </option>
            ))}
          </Select>
        )}
      </Field>

      <Fieldset
        legend="Workout style"
        hint="A flexible pool gives you more options than you need, and you pick what you feel like."
        error={errors.workoutStyle}
      >
        <OptionGrid className="lg:grid-cols-2">
          {WORKOUT_STYLES.map((style) => (
            <OptionCard
              key={style}
              type="radio"
              name="workoutStyle"
              label={WORKOUT_STYLE_LABELS[style]}
              description={style === 'flexible_pool' ? 'Recommended default' : undefined}
              checked={state.workoutStyle === style}
              onChange={() => patch({ workoutStyle: style })}
            />
          ))}
        </OptionGrid>
      </Fieldset>
    </div>
  );
}

export function ScheduleFieldset({
  state,
  patch,
  errors = {},
}: {
  state: ProfileFormState;
  patch: Patch;
  errors?: Record<string, string>;
}) {
  return (
    <div className="space-y-5">
      <Fieldset
        legend="Which days do you want to train?"
        hint="You can change these any time on the Schedule page."
        error={errors.workoutDays}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {WEEKDAYS.map((weekday) => (
            <OptionCard
              key={weekday}
              label={WEEKDAY_LABELS[weekday]}
              checked={state.workoutDays.includes(weekday)}
              onChange={() => patch({ workoutDays: toggle(state.workoutDays, weekday) })}
            />
          ))}
        </div>
      </Fieldset>

      <Field
        label="What time should workouts be ready?"
        hint={`Interpreted in your timezone (${state.timezone}). Reminders arrive then, and a check-in follows 24 hours later.`}
        error={errors.workoutTime}
      >
        {(props) => (
          <Input
            {...props}
            type="time"
            value={state.workoutTime}
            required
            className="w-40"
            onChange={(event) => patch({ workoutTime: event.currentTarget.value })}
          />
        )}
      </Field>

      <Field label="Timezone" error={errors.timezone}>
        {(props) => (
          <Input
            {...props}
            value={state.timezone}
            onChange={(event) => patch({ timezone: event.currentTarget.value })}
          />
        )}
      </Field>
    </div>
  );
}

/** Filterable checkbox list, so a 100-entry library stays navigable. */
function ExercisePicker({
  label,
  hint,
  options,
  selected,
  onChange,
}: {
  label: string;
  hint: string;
  options: readonly ExerciseOption[];
  selected: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options;
    return options.filter(
      (option) =>
        option.name.toLowerCase().includes(needle) ||
        option.category.toLowerCase().includes(needle),
    );
  }, [options, query]);

  return (
    <Fieldset legend={label} hint={hint}>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={query}
          placeholder="Search exercises"
          aria-label={`Search exercises for ${label}`}
          className="pl-9"
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </div>

      {selected.length > 0 ? (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {selected.length} selected
        </p>
      ) : null}

      <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
        {filtered.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">No exercises match that.</p>
        ) : (
          filtered.map((option) => (
            <label
              key={option.slug}
              className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded px-2 text-sm hover:bg-muted"
            >
              <input
                type="checkbox"
                className="size-4"
                checked={selected.includes(option.slug)}
                onChange={() => onChange(toggle(selected, option.slug))}
              />
              <span className="min-w-0 flex-1 truncate">{option.name}</span>
            </label>
          ))
        )}
      </div>
    </Fieldset>
  );
}

export function RestrictionsFieldset({
  state,
  patch,
  exercises,
}: {
  state: ProfileFormState;
  patch: Patch;
  exercises: readonly ExerciseOption[];
}) {
  return (
    <div className="space-y-6">
      <ExercisePicker
        label="Exercises you would rather not do"
        hint="These are removed from your pools entirely."
        options={exercises}
        selected={state.dislikedExercises}
        onChange={(next) => patch({ dislikedExercises: next })}
      />

      <ExercisePicker
        label="Exercises you cannot do"
        hint="Also removed. You do not need to tell us why."
        options={exercises}
        selected={state.cannotDoExercises}
        onChange={(next) => patch({ cannotDoExercises: next })}
      />

      <Fieldset
        legend="Equipment you would rather not use"
        hint="Useful if you have access to something but avoid it."
      >
        <OptionGrid>
          {EQUIPMENT_TYPES.filter((item) => item !== 'bodyweight').map((item) => (
            <OptionCard
              key={item}
              label={EQUIPMENT_LABELS[item]}
              checked={state.avoidEquipment.includes(item)}
              onChange={() => patch({ avoidEquipment: toggle(state.avoidEquipment, item) })}
            />
          ))}
        </OptionGrid>
      </Fieldset>

      <Field
        label="Anything we should work around?"
        hint="Optional and free-form. Please do not share medical details - a plain note like 'keep impact low' is all we need."
      >
        {(props) => (
          <Textarea
            {...props}
            value={state.limitations}
            maxLength={1000}
            placeholder="Keep jumping out of strength days."
            onChange={(event) => patch({ limitations: event.currentTarget.value })}
          />
        )}
      </Field>

      <Field label="Movements you want substituted" hint="Optional.">
        {(props) => (
          <Textarea
            {...props}
            value={state.substitutions}
            maxLength={1000}
            placeholder="Swap overhead pressing for floor pressing."
            onChange={(event) => patch({ substitutions: event.currentTarget.value })}
          />
        )}
      </Field>
    </div>
  );
}

export function CardioFieldset({ state, patch }: { state: ProfileFormState; patch: Patch }) {
  const cardio = state.cardio;
  const patchCardio = (changes: Partial<CardioPatternInput>) =>
    patch({ cardio: { ...cardio, ...changes } });

  return (
    <div className="space-y-5">
      <Fieldset legend="Do you run or do other cardio?">
        <div className="grid gap-2 sm:grid-cols-2">
          <OptionCard
            type="radio"
            name="runs"
            label="Yes"
            description="Workouts will include runner-support work and ease off after hard efforts."
            checked={state.runs}
            onChange={() => patch({ runs: true })}
          />
          <OptionCard
            type="radio"
            name="runs"
            label="Not right now"
            checked={!state.runs}
            onChange={() => patch({ runs: false, cardio: EMPTY_CARDIO })}
          />
        </div>
      </Fieldset>

      {state.runs ? (
        <div className="space-y-5 rounded-lg border border-border p-4">
          <Fieldset legend="Which days do you usually run or train cardio?">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {WEEKDAYS.map((weekday) => (
                <OptionCard
                  key={weekday}
                  label={WEEKDAY_LABELS[weekday]}
                  checked={cardio.runDays.includes(weekday)}
                  onChange={() => patchCardio({ runDays: toggle(cardio.runDays, weekday) })}
                />
              ))}
            </div>
          </Fieldset>

          <Field label="Typical weekly distance" hint="Optional.">
            {(props) => (
              <div className="flex gap-2">
                <Input
                  {...props}
                  type="number"
                  min={0}
                  step="0.1"
                  inputMode="decimal"
                  value={cardio.weeklyDistance ?? ''}
                  placeholder="15"
                  onChange={(event) =>
                    patchCardio({
                      weeklyDistance: event.currentTarget.value
                        ? Number(event.currentTarget.value)
                        : null,
                    })
                  }
                />
                <Select
                  value={cardio.distanceUnit}
                  aria-label="Distance unit"
                  className="w-24"
                  onChange={(event) =>
                    patchCardio({ distanceUnit: event.currentTarget.value as DistanceUnit })
                  }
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

          <Field label="What are you working toward?" hint="Optional.">
            {(props) => (
              <Input
                {...props}
                value={cardio.trainingGoal ?? ''}
                maxLength={500}
                placeholder="First 10K in about eight weeks."
                onChange={(event) =>
                  patchCardio({ trainingGoal: event.currentTarget.value || null })
                }
              />
            )}
          </Field>

          <Field label="Recent races" hint="Optional.">
            {(props) => (
              <Input
                {...props}
                value={cardio.recentRaces ?? ''}
                maxLength={1000}
                placeholder="5K in 27:40 two months ago."
                onChange={(event) =>
                  patchCardio({ recentRaces: event.currentTarget.value || null })
                }
              />
            )}
          </Field>

          <Fieldset legend="What kinds of cardio do you do?">
            <OptionGrid>
              {ACTIVITY_TYPES.map((type) => (
                <OptionCard
                  key={type}
                  label={ACTIVITY_TYPE_LABELS[type]}
                  checked={cardio.cardioTypes.includes(type)}
                  onChange={() =>
                    patchCardio({
                      cardioTypes: toggle(cardio.cardioTypes, type) as ActivityType[],
                    })
                  }
                />
              ))}
            </OptionGrid>
          </Fieldset>
        </div>
      ) : null}
    </div>
  );
}

/** Converts form state into the payload the Server Action validates. */
export function toOnboardingPayload(state: ProfileFormState) {
  return {
    name: state.name.trim() || undefined,
    timezone: state.timezone,
    equipment: state.equipment,
    goals: state.goals,
    weeklyFrequency: state.weeklyFrequency,
    workoutDays: state.workoutDays,
    workoutTime: state.workoutTime,
    sessionMinutes: state.sessionMinutes,
    workoutStyle: state.workoutStyle,
    dislikedExercises: state.dislikedExercises,
    cannotDoExercises: state.cannotDoExercises,
    avoidEquipment: state.avoidEquipment,
    limitations: state.limitations,
    substitutions: state.substitutions,
    runs: state.runs,
    cardio: state.runs ? state.cardio : undefined,
    notes: state.notes.trim() || undefined,
  };
}
