'use server';

import { revalidatePath } from 'next/cache';
import type { ActionResult } from '@/lib/errors';
import {
  activityCreateSchema,
  activityDeleteSchema,
  notificationReadSchema,
  onboardingSchema,
  profileSettingsSchema,
  scheduleCreateSchema,
  scheduleDeleteSchema,
  scheduleUpdateSchema,
  themeSchema,
} from '@/lib/validation/forms';
import { createActivity, removeActivity } from '../services/activities';
import { completeOnboarding, saveProfileSettings } from '../services/onboarding';
import { addSchedule, removeSchedule, updateSchedule } from '../services/schedules';
import { parseInput, runAuthed } from './shared';

/**
 * Onboarding, settings, schedule, activity and notification actions.
 *
 * Grouped together because they are all "write a preference, revalidate the
 * pages that read it" - the interesting logic lives in the services, and these
 * are the thin validated boundary in front of them.
 */

/* ------------------------------------------------------------- onboarding */

export async function completeOnboardingAction(
  input: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(onboardingSchema, input);
    await completeOnboarding(repositories, user.id, parsed);

    revalidatePath('/', 'layout');
    return { redirectTo: '/dashboard' };
  });
}

/* --------------------------------------------------------------- settings */

export async function saveSettingsAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(profileSettingsSchema, input);
    await saveProfileSettings(repositories, user.id, parsed);

    revalidatePath('/', 'layout');
    revalidatePath('/settings');
    revalidatePath('/dashboard');
    return undefined;
  });
}

export async function saveThemeAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(themeSchema, input);
    await repositories.users.update(user.id, { themePreference: parsed.themePreference });
    return undefined;
  });
}

/* --------------------------------------------------------------- schedule */

export async function addScheduleAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(scheduleCreateSchema, input);
    const created = await addSchedule(repositories, user.id, parsed);

    revalidatePath('/schedule');
    revalidatePath('/dashboard');
    return { id: created.id };
  });
}

export async function updateScheduleAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAuthed(async ({ user, repositories }) => {
    const { id, ...changes } = parseInput(scheduleUpdateSchema, input);
    await updateSchedule(repositories, user.id, id, changes);

    revalidatePath('/schedule');
    revalidatePath('/dashboard');
    return undefined;
  });
}

export async function deleteScheduleAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(scheduleDeleteSchema, input);
    await removeSchedule(repositories, user.id, parsed.id);

    revalidatePath('/schedule');
    revalidatePath('/dashboard');
    return undefined;
  });
}

/* --------------------------------------------------------------- activity */

export async function createActivityAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(activityCreateSchema, input);
    const created = await createActivity(repositories, user.id, parsed);

    revalidatePath('/activity');
    // Cardio changes how the next workout is built, so the dashboard's
    // explanation of today's session can change too.
    revalidatePath('/dashboard');
    return { id: created.id };
  });
}

export async function deleteActivityAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(activityDeleteSchema, input);
    await removeActivity(repositories, user.id, parsed.id);

    revalidatePath('/activity');
    revalidatePath('/dashboard');
    return undefined;
  });
}

/* ---------------------------------------------------------- notifications */

export async function markNotificationReadAction(
  input: unknown,
): Promise<ActionResult<undefined>> {
  return runAuthed(async ({ user, repositories }) => {
    const parsed = parseInput(notificationReadSchema, input);

    const owned = await repositories.notifications.list(user.id, { limit: 200 });
    if (!owned.some((notification) => notification.id === parsed.id)) {
      // Treated as a no-op rather than an error: the id is not the user's, and
      // saying so would confirm that it exists.
      return undefined;
    }

    await repositories.notifications.markRead(parsed.id, new Date());

    revalidatePath('/notifications');
    revalidatePath('/', 'layout');
    return undefined;
  });
}

export async function markAllNotificationsReadAction(): Promise<ActionResult<{ count: number }>> {
  return runAuthed(async ({ user, repositories }) => {
    const count = await repositories.notifications.markAllRead(user.id, new Date());

    revalidatePath('/notifications');
    revalidatePath('/', 'layout');
    return { count };
  });
}
