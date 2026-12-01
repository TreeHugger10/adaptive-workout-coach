import type { OnboardingInput, ProfileSettingsInput } from '@/lib/validation/forms';
import { equipmentTypeSchema } from '@/lib/validation/domain';
import { notFound } from '@/lib/errors';
import type { RestrictionRecord, UserProfileRecord, UserRecord } from '../ports/models';
import type { Repositories } from '../ports/repository';

/**
 * Onboarding and settings.
 *
 * Both write the same three things - profile, equipment, restrictions - so they
 * share one code path. Settings is onboarding without the schedule step, which
 * is why `saveProfileSettings` delegates here rather than duplicating the
 * mapping.
 */

/** Turns the free-text and list restriction answers into storable rows. */
export function buildRestrictions(
  input: Pick<
    OnboardingInput,
    'dislikedExercises' | 'cannotDoExercises' | 'avoidEquipment' | 'limitations' | 'substitutions'
  >,
): Omit<RestrictionRecord, 'id' | 'userId'>[] {
  const rows: Omit<RestrictionRecord, 'id' | 'userId'>[] = [];

  for (const slug of input.dislikedExercises) {
    rows.push({ exerciseId: slug, restrictionText: slug, kind: 'dislike' });
  }
  for (const slug of input.cannotDoExercises) {
    rows.push({ exerciseId: slug, restrictionText: slug, kind: 'cannot_do' });
  }
  for (const equipment of input.avoidEquipment) {
    rows.push({ exerciseId: null, restrictionText: equipment, kind: 'avoid_equipment' });
  }

  // Limitations are stored verbatim and never parsed for medical meaning: the
  // app does not ask users to disclose medical information, so it does not try
  // to interpret what they do share.
  if (input.limitations.trim()) {
    rows.push({ exerciseId: null, restrictionText: input.limitations.trim(), kind: 'limitation' });
  }
  if (input.substitutions.trim()) {
    rows.push({
      exerciseId: null,
      restrictionText: input.substitutions.trim(),
      kind: 'substitute',
    });
  }

  return rows;
}

function toProfileRecord(userId: string, input: OnboardingInput): UserProfileRecord {
  return {
    userId,
    sessionMinutes: input.sessionMinutes,
    workoutStyle: input.workoutStyle,
    goals: input.goals,
    weeklyFrequency: input.weeklyFrequency,
    runs: input.runs,
    cardioPattern: input.runs ? (input.cardio ?? null) : null,
    notes: input.notes?.trim() || null,
  };
}

export interface OnboardingResult {
  readonly user: UserRecord;
  readonly profile: UserProfileRecord;
  readonly scheduleCount: number;
}

/**
 * Completes first-run onboarding.
 *
 * Writes the profile, equipment and restrictions, creates the recurring
 * schedule from the chosen days and time, and stamps `onboardedAt` so the app
 * stops redirecting back here.
 */
export async function completeOnboarding(
  repositories: Repositories,
  userId: string,
  input: OnboardingInput,
): Promise<OnboardingResult> {
  const existing = await repositories.users.findById(userId);
  if (!existing) throw notFound(`User not found: ${userId}`);

  const profile = await repositories.users.upsertProfile(toProfileRecord(userId, input));

  await repositories.users.replaceEquipment(userId, input.equipment);
  await repositories.users.replaceRestrictions(userId, buildRestrictions(input));

  const schedules = input.workoutDays.map((weekday) => ({
    weekday,
    localTime: input.workoutTime,
    enabled: true,
  }));
  const created = await repositories.schedules.replaceAll(userId, schedules);

  const user = await repositories.users.update(userId, {
    name: input.name?.trim() || existing.name,
    timezone: input.timezone,
    onboardedAt: existing.onboardedAt ?? new Date(),
  });

  return { user, profile, scheduleCount: created.length };
}

/** Saves the settings page, which is onboarding minus the schedule step. */
export async function saveProfileSettings(
  repositories: Repositories,
  userId: string,
  input: ProfileSettingsInput,
): Promise<OnboardingResult> {
  const existing = await repositories.users.findById(userId);
  if (!existing) throw notFound(`User not found: ${userId}`);

  const profile = await repositories.users.upsertProfile(
    toProfileRecord(userId, { ...input, workoutDays: [], workoutTime: '17:00' }),
  );

  await repositories.users.replaceEquipment(userId, input.equipment);
  await repositories.users.replaceRestrictions(userId, buildRestrictions(input));

  const user = await repositories.users.update(userId, {
    name: input.name?.trim() || existing.name,
    timezone: input.timezone,
    ...(input.themePreference ? { themePreference: input.themePreference } : {}),
    ...(input.aiProvider ? { aiProvider: input.aiProvider } : {}),
  });

  const schedules = await repositories.schedules.list(userId);

  return { user, profile, scheduleCount: schedules.length };
}

export function needsOnboarding(user: UserRecord): boolean {
  return user.onboardedAt === null;
}

/** Rebuilds the settings form's initial values from stored state. */
export async function loadSettingsFormValues(
  repositories: Repositories,
  userId: string,
): Promise<ProfileSettingsInput> {
  const [user, profile, equipment, restrictions] = await Promise.all([
    repositories.users.findById(userId),
    repositories.users.getProfile(userId),
    repositories.users.listEquipment(userId),
    repositories.users.listRestrictions(userId),
  ]);

  if (!user) throw notFound(`User not found: ${userId}`);

  const byKind = (kind: RestrictionRecord['kind']) =>
    restrictions.filter((restriction) => restriction.kind === kind);

  return {
    name: user.name ?? undefined,
    timezone: user.timezone,
    equipment: equipment.length > 0 ? equipment.map((row) => row.equipmentType) : ['bodyweight'],
    goals: profile?.goals.length ? [...profile.goals] : ['general_fitness'],
    weeklyFrequency: profile?.weeklyFrequency ?? 3,
    sessionMinutes: profile?.sessionMinutes ?? 45,
    workoutStyle: profile?.workoutStyle ?? 'flexible_pool',
    dislikedExercises: byKind('dislike').flatMap((row) => (row.exerciseId ? [row.exerciseId] : [])),
    cannotDoExercises: byKind('cannot_do').flatMap((row) =>
      row.exerciseId ? [row.exerciseId] : [],
    ),
    avoidEquipment: byKind('avoid_equipment').flatMap((row) => {
      const parsed = equipmentTypeSchema.safeParse(row.restrictionText);
      return parsed.success ? [parsed.data] : [];
    }),
    limitations: byKind('limitation')[0]?.restrictionText ?? '',
    substitutions: byKind('substitute')[0]?.restrictionText ?? '',
    runs: profile?.runs ?? false,
    // The stored record uses readonly arrays; the form schema wants mutable
    // ones, so they are copied rather than cast.
    cardio: profile?.cardioPattern
      ? {
          ...profile.cardioPattern,
          runDays: [...profile.cardioPattern.runDays],
          cardioTypes: [...profile.cardioPattern.cardioTypes],
        }
      : undefined,
    notes: profile?.notes ?? undefined,
    themePreference: user.themePreference,
    aiProvider: user.aiProvider,
  };
}
