import { describe, expect, it } from 'vitest';
import {
  completeOnboarding,
  loadSettingsFormValues,
  needsOnboarding,
  saveProfileSettings,
} from '@/server/services/onboarding';
import { loadUserContext } from '@/server/services/context';
import { freshApp, onboardingInput, TZ } from '../helpers/app';

describe('completeOnboarding', () => {
  it('creates the profile, equipment, restrictions and schedule', async () => {
    const repositories = await freshApp();
    const user = await repositories.users.create({ email: 'new@example.com' });

    expect(needsOnboarding(user)).toBe(true);

    const result = await completeOnboarding(
      repositories,
      user.id,
      onboardingInput({
        equipment: ['bodyweight', 'dumbbells', 'bench'],
        goals: ['strength', 'running_support'],
        weeklyFrequency: 3,
        workoutDays: [1, 3, 5],
        workoutTime: '07:30',
        sessionMinutes: 30,
        runs: true,
        cardio: {
          runDays: [2, 6],
          weeklyDistance: 12,
          distanceUnit: 'mi',
          trainingGoal: 'First 10K',
          recentRaces: null,
          cardioTypes: ['run'],
        },
      }),
    );

    expect(result.scheduleCount).toBe(3);
    expect(needsOnboarding(result.user)).toBe(false);
    expect(result.user.timezone).toBe(TZ);

    const profile = await repositories.users.getProfile(user.id);
    expect(profile).not.toBeNull();
    expect(profile?.sessionMinutes).toBe(30);
    expect(profile?.goals).toEqual(['strength', 'running_support']);
    expect(profile?.runs).toBe(true);
    expect(profile?.cardioPattern?.trainingGoal).toBe('First 10K');

    const equipment = await repositories.users.listEquipment(user.id);
    expect(equipment.map((row) => row.equipmentType).sort()).toEqual([
      'bench',
      'bodyweight',
      'dumbbells',
    ]);

    const schedules = await repositories.schedules.list(user.id);
    expect(schedules.map((row) => row.weekday)).toEqual([1, 3, 5]);
    expect(schedules.every((row) => row.localTime === '07:30' && row.enabled)).toBe(true);
  });

  it('stores restrictions under the right kinds', async () => {
    const repositories = await freshApp();
    const user = await repositories.users.create({ email: 'restricted@example.com' });

    await completeOnboarding(
      repositories,
      user.id,
      onboardingInput({
        dislikedExercises: ['hammer-curl'],
        cannotDoExercises: ['pull-up'],
        avoidEquipment: ['machines'],
        limitations: 'No jumping please.',
        substitutions: 'Floor press instead of overhead press.',
      }),
    );

    const restrictions = await repositories.users.listRestrictions(user.id);
    const byKind = Object.fromEntries(
      restrictions.map((row) => [row.kind, row]),
    );

    expect(byKind.dislike?.exerciseId).toBe('hammer-curl');
    expect(byKind.cannot_do?.exerciseId).toBe('pull-up');
    expect(byKind.avoid_equipment?.restrictionText).toBe('machines');
    expect(byKind.limitation?.restrictionText).toBe('No jumping please.');
    expect(byKind.substitute?.restrictionText).toContain('Floor press');
  });

  it('turns restrictions into engine exclusions', async () => {
    const repositories = await freshApp();
    const user = await repositories.users.create({ email: 'engine@example.com' });

    await completeOnboarding(
      repositories,
      user.id,
      onboardingInput({
        equipment: ['full_commercial_gym'],
        dislikedExercises: ['hammer-curl'],
        cannotDoExercises: ['pull-up'],
        avoidEquipment: ['machines'],
        limitations: 'No jumping please.',
      }),
    );

    const context = await loadUserContext(repositories, user.id);

    expect(context.engineProfile.excludedExerciseSlugs).toContain('hammer-curl');
    expect(context.engineProfile.excludedExerciseSlugs).toContain('pull-up');
    expect(context.engineProfile.excludedEquipment).toContain('machines');
    expect(context.engineProfile.restrictionNotes).toContain('No jumping please.');
  });

  it('is idempotent and keeps the original onboarding timestamp', async () => {
    const repositories = await freshApp();
    const user = await repositories.users.create({ email: 'again@example.com' });

    const first = await completeOnboarding(repositories, user.id, onboardingInput());
    const second = await completeOnboarding(
      repositories,
      user.id,
      onboardingInput({ sessionMinutes: 60 }),
    );

    expect(second.user.onboardedAt?.getTime()).toBe(first.user.onboardedAt?.getTime());

    const profile = await repositories.users.getProfile(user.id);
    expect(profile?.sessionMinutes).toBe(60);

    const equipment = await repositories.users.listEquipment(user.id);
    // Replaced, not appended.
    expect(equipment).toHaveLength(2);
  });

  it('rejects onboarding for a user that does not exist', async () => {
    const repositories = await freshApp();
    await expect(
      completeOnboarding(repositories, 'user_missing', onboardingInput()),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('settings round-trip', () => {
  it('reloads what onboarding saved', async () => {
    const repositories = await freshApp();
    const user = await repositories.users.create({ email: 'settings@example.com' });

    await completeOnboarding(
      repositories,
      user.id,
      onboardingInput({
        equipment: ['bodyweight', 'dumbbells', 'resistance_bands'],
        goals: ['muscle_gain', 'mobility'],
        sessionMinutes: 60,
        workoutStyle: 'upper_lower',
        dislikedExercises: ['hammer-curl'],
        avoidEquipment: ['cable_machine'],
        limitations: 'Keep it low impact.',
        runs: true,
        cardio: {
          runDays: [3],
          weeklyDistance: 8,
          distanceUnit: 'km',
          trainingGoal: null,
          recentRaces: null,
          cardioTypes: ['run', 'cycling'],
        },
      }),
    );

    const values = await loadSettingsFormValues(repositories, user.id);

    expect(values.equipment.sort()).toEqual(['bodyweight', 'dumbbells', 'resistance_bands']);
    expect(values.goals).toEqual(['muscle_gain', 'mobility']);
    expect(values.sessionMinutes).toBe(60);
    expect(values.workoutStyle).toBe('upper_lower');
    expect(values.dislikedExercises).toEqual(['hammer-curl']);
    expect(values.avoidEquipment).toEqual(['cable_machine']);
    expect(values.limitations).toBe('Keep it low impact.');
    expect(values.runs).toBe(true);
    expect(values.cardio?.distanceUnit).toBe('km');
  });

  it('saves settings without touching the schedule', async () => {
    const repositories = await freshApp();
    const user = await repositories.users.create({ email: 'keep-schedule@example.com' });

    await completeOnboarding(
      repositories,
      user.id,
      onboardingInput({ workoutDays: [1, 3, 5] }),
    );

    const before = await repositories.schedules.list(user.id);

    const values = await loadSettingsFormValues(repositories, user.id);
    await saveProfileSettings(repositories, user.id, {
      ...values,
      sessionMinutes: 20,
      themePreference: 'dark',
      aiProvider: 'deterministic',
    });

    const after = await repositories.schedules.list(user.id);
    expect(after.map((row) => row.weekday)).toEqual(before.map((row) => row.weekday));

    const updated = await repositories.users.findById(user.id);
    expect(updated?.themePreference).toBe('dark');

    const profile = await repositories.users.getProfile(user.id);
    expect(profile?.sessionMinutes).toBe(20);
  });
});
