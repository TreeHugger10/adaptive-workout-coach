import { describe, expect, it } from 'vitest';
import { requireExercise } from '@/data/exercises';
import { createMemoryRepositories } from '@/server/repositories/memory';
import { DEMO_EMAIL, seedDemoData } from '@/server/seed/demo';
import { loadDashboard } from '@/server/services/dashboard';
import { loadMuscleCoverage } from '@/server/services/context';
import { BASE_NOW } from '../helpers/app';

/**
 * The demo is a product surface, not a fixture: someone cloning the repository
 * judges the app by it. These tests assert the documented demo scenario rather
 * than just "seeding did not throw".
 */

describe('seedDemoData', () => {
  it('produces the documented demo scenario', async () => {
    const repositories = createMemoryRepositories();
    const result = await seedDemoData(repositories, BASE_NOW);

    expect(result.exerciseCount).toBeGreaterThanOrEqual(60);
    expect(result.user.email).toBe(DEMO_EMAIL);
    expect(result.user.isDemo).toBe(true);
    expect(result.user.onboardedAt).not.toBeNull();
    expect(result.workoutsLogged).toBeGreaterThanOrEqual(5);
    expect(result.activitiesLogged).toBeGreaterThanOrEqual(8);

    const profile = await repositories.users.getProfile(result.user.id);
    expect(profile?.runs).toBe(true);
    expect(profile?.workoutStyle).toBe('flexible_pool');
    expect(profile?.sessionMinutes).toBe(45);

    const equipment = await repositories.users.listEquipment(result.user.id);
    expect(equipment.map((row) => row.equipmentType).sort()).toEqual([
      'bodyweight',
      'dumbbells',
    ]);

    const schedules = await repositories.schedules.list(result.user.id);
    expect(schedules).toHaveLength(3);
    expect(schedules.map((row) => row.weekday).sort()).toEqual([1, 3, 6]);
  });

  it('only ever offers dumbbell and bodyweight exercises', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const sessions = await repositories.workouts.list(user.id);
    expect(sessions.length).toBeGreaterThan(5);

    for (const session of sessions) {
      for (const exercise of session.exercises) {
        for (const item of requireExercise(exercise.exerciseId).equipment) {
          expect(['bodyweight', 'dumbbells']).toContain(item);
        }
      }
    }
  });

  it('includes completed, partial and skipped sessions', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const counts = await repositories.workouts.countByStatus(user.id);

    expect(counts.COMPLETED).toBeGreaterThanOrEqual(3);
    expect(counts.PARTIAL).toBeGreaterThanOrEqual(1);
    expect(counts.SKIPPED).toBeGreaterThanOrEqual(1);
    expect(counts.PLANNED).toBeGreaterThanOrEqual(1);
  });

  it('shows a user who usually completes five to seven of ten options', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const sessions = await repositories.workouts.list(user.id, { statuses: ['COMPLETED'] });
    expect(sessions.length).toBeGreaterThan(0);

    for (const session of sessions) {
      const completed = session.exercises.filter((exercise) => exercise.completed).length;
      expect(session.exercises).toHaveLength(10);
      expect(completed).toBeGreaterThanOrEqual(5);
      expect(completed).toBeLessThanOrEqual(7);
    }
  });

  it('includes core work in every generated session', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const sessions = await repositories.workouts.list(user.id);

    for (const session of sessions) {
      const coreCount = session.exercises.filter((exercise) => {
        const library = requireExercise(exercise.exerciseId);
        return library.coreCategory !== null || library.category === 'core';
      }).length;
      expect(coreCount).toBeGreaterThanOrEqual(2);
    }
  });

  it('includes runner-support work, since the demo user runs', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const sessions = await repositories.workouts.list(user.id);
    const withRunnerWork = sessions.filter((session) =>
      session.exercises.some(
        (exercise) => requireExercise(exercise.exerciseId).runnerSupport === 'key',
      ),
    );

    expect(withRunnerWork.length).toBe(sessions.length);
  });

  it('builds a varied muscle-coverage picture rather than a flat one', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const coverage = await loadMuscleCoverage(repositories, user.id, BASE_NOW);
    const levels = new Set(coverage.map((score) => score.level));

    expect(coverage).toHaveLength(15);
    // A good demo shows contrast: not every group at the same level.
    expect(levels.size).toBeGreaterThanOrEqual(2);
    expect(coverage.some((score) => score.score > 0)).toBe(true);
  });

  it('leaves a pending 24-hour check-in to demonstrate the follow-up', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const dashboard = await loadDashboard(repositories, user.id, BASE_NOW);

    expect(dashboard.pendingFollowUp).not.toBeNull();
    expect(dashboard.pendingFollowUp?.type).toBe('WORKOUT_FOLLOW_UP');
    expect(dashboard.pendingFollowUp?.sentAt).not.toBeNull();
    expect(dashboard.unreadNotifications).toBeGreaterThan(0);
  });

  it('leaves an upcoming planned workout', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const planned = await repositories.workouts.list(user.id, { statuses: ['PLANNED'] });
    expect(planned.length).toBeGreaterThanOrEqual(1);

    const next = await repositories.workouts.findNextPlanned(user.id, BASE_NOW);
    expect(next).not.toBeNull();
    expect(next?.exercises.length).toBeGreaterThan(0);
  });

  it('records the cardio history that drives the lower-body damping', async () => {
    const repositories = createMemoryRepositories();
    const { user } = await seedDemoData(repositories, BASE_NOW);

    const activities = await repositories.activities.list(user.id);
    expect(activities.length).toBeGreaterThanOrEqual(8);
    expect(activities.some((activity) => activity.activityType === 'run')).toBe(true);
    expect(activities.some((activity) => activity.intensity === 'hard')).toBe(true);
  });

  it('is safe to run twice', async () => {
    const repositories = createMemoryRepositories();
    await seedDemoData(repositories, BASE_NOW);
    const second = await seedDemoData(repositories, BASE_NOW);

    expect(second.workoutsLogged).toBe(0);

    const users = await repositories.users.findByEmail(DEMO_EMAIL);
    expect(users).not.toBeNull();
  });
});
