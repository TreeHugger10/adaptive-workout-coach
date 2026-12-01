import { EXERCISE_LIBRARY } from '@/data/exercises';
import { conflict, notFound } from '@/lib/errors';
import { createId } from '@/lib/utils';
import {
  WORKOUT_STATUSES,
  type Exercise,
  type NotificationType,
  type WorkoutStatus,
} from '@/types/domain';
import type {
  ActivityRecord,
  EquipmentRecord,
  MuscleCoverageRecord,
  NotificationRecord,
  RestrictionRecord,
  ScheduleRecord,
  UserProfileRecord,
  UserRecord,
  WorkoutDetail,
  WorkoutExerciseRecord,
  WorkoutLogRecord,
  WorkoutSessionRecord,
} from '../ports/models';
import type {
  ActivityRepository,
  CreateUserInput,
  CreateWorkoutInput,
  ExerciseRepository,
  ListWorkoutsOptions,
  NotificationRepository,
  Repositories,
  ScheduleRepository,
  UpdateUserInput,
  UserRepository,
  WorkoutRepository,
} from '../ports/repository';

/**
 * In-process storage driver.
 *
 * Two jobs:
 *
 *  1. `DATA_DRIVER=memory` lets someone clone the repository and run the whole
 *     application - onboarding, generation, logging, follow-ups - without
 *     installing Postgres. That is what makes the demo genuinely one command.
 *  2. The integration tests run against it, so they exercise the real services
 *     and the real workout engine with no database and no mocking of business
 *     logic.
 *
 * It enforces the same uniqueness constraints as the Prisma schema, because a
 * test that passes here must also pass against Postgres.
 */

interface MemoryState {
  users: UserRecord[];
  profiles: UserProfileRecord[];
  equipment: EquipmentRecord[];
  restrictions: RestrictionRecord[];
  schedules: ScheduleRecord[];
  exercises: Exercise[];
  sessions: WorkoutSessionRecord[];
  workoutExercises: WorkoutExerciseRecord[];
  logs: WorkoutLogRecord[];
  coverage: MuscleCoverageRecord[];
  activities: ActivityRecord[];
  notifications: NotificationRecord[];
}

function emptyState(): MemoryState {
  return {
    users: [],
    profiles: [],
    equipment: [],
    restrictions: [],
    schedules: [],
    exercises: [...EXERCISE_LIBRARY],
    sessions: [],
    workoutExercises: [],
    logs: [],
    coverage: [],
    activities: [],
    notifications: [],
  };
}

const clone = <T>(value: T): T => ({ ...value }) as T;
const cloneAll = <T>(values: readonly T[]): T[] => values.map(clone);

class MemoryUserRepository implements UserRepository {
  constructor(private readonly state: MemoryState) {}

  async findById(id: string): Promise<UserRecord | null> {
    const found = this.state.users.find((user) => user.id === id);
    return found ? clone(found) : null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    const found = this.state.users.find((user) => user.email === normalized);
    return found ? clone(found) : null;
  }

  async findDemoUser(): Promise<UserRecord | null> {
    const found = this.state.users.find((user) => user.isDemo);
    return found ? clone(found) : null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    const email = input.email.trim().toLowerCase();
    if (this.state.users.some((user) => user.email === email)) {
      throw conflict(`User already exists: ${email}`);
    }

    const now = new Date();
    const user: UserRecord = {
      id: createId('user'),
      email,
      name: input.name ?? null,
      passwordHash: input.passwordHash ?? null,
      timezone: input.timezone ?? 'UTC',
      isDemo: input.isDemo ?? false,
      onboardedAt: null,
      themePreference: 'system',
      aiProvider: 'deterministic',
      createdAt: now,
      updatedAt: now,
    };

    this.state.users.push(user);
    return clone(user);
  }

  async update(id: string, input: UpdateUserInput): Promise<UserRecord> {
    const index = this.state.users.findIndex((user) => user.id === id);
    if (index === -1) throw notFound(`User not found: ${id}`);

    const updated: UserRecord = {
      ...this.state.users[index]!,
      ...input,
      updatedAt: new Date(),
    };
    this.state.users[index] = updated;
    return clone(updated);
  }

  async getProfile(userId: string): Promise<UserProfileRecord | null> {
    const found = this.state.profiles.find((profile) => profile.userId === userId);
    return found ? clone(found) : null;
  }

  async upsertProfile(profile: UserProfileRecord): Promise<UserProfileRecord> {
    const index = this.state.profiles.findIndex((item) => item.userId === profile.userId);
    if (index === -1) this.state.profiles.push(profile);
    else this.state.profiles[index] = profile;
    return clone(profile);
  }

  async listEquipment(userId: string): Promise<EquipmentRecord[]> {
    return cloneAll(this.state.equipment.filter((item) => item.userId === userId));
  }

  async replaceEquipment(
    userId: string,
    equipmentTypes: readonly string[],
  ): Promise<EquipmentRecord[]> {
    this.state.equipment = this.state.equipment.filter((item) => item.userId !== userId);
    const unique = [...new Set(equipmentTypes)];
    const created = unique.map((equipmentType) => ({
      id: createId('equip'),
      userId,
      equipmentType: equipmentType as EquipmentRecord['equipmentType'],
    }));
    this.state.equipment.push(...created);
    return cloneAll(created);
  }

  async listRestrictions(userId: string): Promise<RestrictionRecord[]> {
    return cloneAll(this.state.restrictions.filter((item) => item.userId === userId));
  }

  async replaceRestrictions(
    userId: string,
    restrictions: readonly Omit<RestrictionRecord, 'id' | 'userId'>[],
  ): Promise<RestrictionRecord[]> {
    this.state.restrictions = this.state.restrictions.filter((item) => item.userId !== userId);
    const created = restrictions.map((restriction) => ({
      ...restriction,
      id: createId('restrict'),
      userId,
    }));
    this.state.restrictions.push(...created);
    return cloneAll(created);
  }
}

class MemoryExerciseRepository implements ExerciseRepository {
  constructor(private readonly state: MemoryState) {}

  async listActive(): Promise<Exercise[]> {
    return this.state.exercises.filter((exercise) => exercise.active).map(clone);
  }

  async findBySlug(slug: string): Promise<Exercise | null> {
    const found = this.state.exercises.find((exercise) => exercise.slug === slug);
    return found ? clone(found) : null;
  }

  async listBySlugs(slugs: readonly string[]): Promise<Exercise[]> {
    const wanted = new Set(slugs);
    return this.state.exercises.filter((exercise) => wanted.has(exercise.slug)).map(clone);
  }

  async upsertMany(exercises: readonly Exercise[]): Promise<number> {
    for (const exercise of exercises) {
      const index = this.state.exercises.findIndex((item) => item.slug === exercise.slug);
      if (index === -1) this.state.exercises.push(exercise);
      else this.state.exercises[index] = exercise;
    }
    return exercises.length;
  }
}

class MemoryWorkoutRepository implements WorkoutRepository {
  constructor(private readonly state: MemoryState) {}

  private detail(session: WorkoutSessionRecord): WorkoutDetail {
    return {
      session: clone(session),
      exercises: cloneAll(
        this.state.workoutExercises
          .filter((item) => item.workoutSessionId === session.id)
          .sort((a, b) => a.orderNumber - b.orderNumber),
      ),
      log: (() => {
        const log = this.state.logs.find((item) => item.workoutSessionId === session.id);
        return log ? clone(log) : null;
      })(),
      coverage: cloneAll(
        this.state.coverage.filter((item) => item.workoutSessionId === session.id),
      ),
    };
  }

  async create(input: CreateWorkoutInput): Promise<WorkoutDetail> {
    const { session, exercises } = input;

    if (session.scheduleId !== null) {
      const duplicate = this.state.sessions.find(
        (item) =>
          item.userId === session.userId &&
          item.scheduleId === session.scheduleId &&
          item.scheduledFor.getTime() === session.scheduledFor.getTime(),
      );
      if (duplicate) {
        throw conflict('A workout already exists for this schedule slot.');
      }
    }

    const created: WorkoutSessionRecord = {
      ...session,
      id: createId('session'),
      generatedAt: session.generatedAt ?? new Date(),
    };
    this.state.sessions.push(created);

    this.state.workoutExercises.push(
      ...exercises.map((exercise) => ({
        ...exercise,
        id: createId('wex'),
        workoutSessionId: created.id,
        completed: false,
        completedAt: null,
      })),
    );

    return this.detail(created);
  }

  async findById(id: string): Promise<WorkoutDetail | null> {
    const session = this.state.sessions.find((item) => item.id === id);
    return session ? this.detail(session) : null;
  }

  async list(userId: string, options: ListWorkoutsOptions = {}): Promise<WorkoutDetail[]> {
    let sessions = this.state.sessions.filter((item) => item.userId === userId);

    if (options.statuses) {
      const wanted = new Set(options.statuses);
      sessions = sessions.filter((item) => wanted.has(item.status));
    }
    if (options.from) {
      sessions = sessions.filter((item) => item.scheduledFor.getTime() >= options.from!.getTime());
    }
    if (options.to) {
      sessions = sessions.filter((item) => item.scheduledFor.getTime() < options.to!.getTime());
    }

    sessions = sessions.sort((a, b) => b.scheduledFor.getTime() - a.scheduledFor.getTime());
    if (options.limit !== undefined) sessions = sessions.slice(0, options.limit);

    return sessions.map((session) => this.detail(session));
  }

  async listRecent(userId: string, limit: number): Promise<WorkoutDetail[]> {
    return this.list(userId, {
      limit,
      statuses: ['COMPLETED', 'PARTIAL', 'SKIPPED'],
    });
  }

  async findByScheduleSlot(
    userId: string,
    scheduleId: string | null,
    scheduledFor: Date,
  ): Promise<WorkoutDetail | null> {
    const session = this.state.sessions.find(
      (item) =>
        item.userId === userId &&
        item.scheduleId === scheduleId &&
        item.scheduledFor.getTime() === scheduledFor.getTime(),
    );
    return session ? this.detail(session) : null;
  }

  async findNextPlanned(userId: string, after: Date): Promise<WorkoutDetail | null> {
    const session = this.state.sessions
      .filter(
        (item) =>
          item.userId === userId &&
          item.status === 'PLANNED' &&
          item.scheduledFor.getTime() >= after.getTime(),
      )
      .sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime())[0];
    return session ? this.detail(session) : null;
  }

  async updateStatus(id: string, status: WorkoutStatus): Promise<WorkoutSessionRecord> {
    const index = this.state.sessions.findIndex((item) => item.id === id);
    if (index === -1) throw notFound(`Workout not found: ${id}`);
    const updated = { ...this.state.sessions[index]!, status };
    this.state.sessions[index] = updated;
    return clone(updated);
  }

  async setExerciseCompletion(
    workoutSessionId: string,
    completedOrderNumbers: readonly number[],
    completedAt: Date,
  ): Promise<WorkoutExerciseRecord[]> {
    const completed = new Set(completedOrderNumbers);

    this.state.workoutExercises = this.state.workoutExercises.map((item) => {
      if (item.workoutSessionId !== workoutSessionId) return item;
      const isCompleted = completed.has(item.orderNumber);
      return {
        ...item,
        completed: isCompleted,
        completedAt: isCompleted ? completedAt : null,
      };
    });

    return cloneAll(
      this.state.workoutExercises
        .filter((item) => item.workoutSessionId === workoutSessionId)
        .sort((a, b) => a.orderNumber - b.orderNumber),
    );
  }

  async upsertLog(
    log: Omit<WorkoutLogRecord, 'id'> & { readonly id?: string },
  ): Promise<WorkoutLogRecord> {
    const index = this.state.logs.findIndex(
      (item) => item.workoutSessionId === log.workoutSessionId,
    );
    const record: WorkoutLogRecord = {
      ...log,
      id: log.id ?? this.state.logs[index]?.id ?? createId('log'),
    };
    if (index === -1) this.state.logs.push(record);
    else this.state.logs[index] = record;
    return clone(record);
  }

  async replaceCoverage(
    workoutSessionId: string,
    coverage: readonly MuscleCoverageRecord[],
  ): Promise<MuscleCoverageRecord[]> {
    this.state.coverage = this.state.coverage.filter(
      (item) => item.workoutSessionId !== workoutSessionId,
    );
    this.state.coverage.push(...coverage);
    return cloneAll(coverage);
  }

  async listUnloggedBefore(cutoff: Date): Promise<WorkoutDetail[]> {
    return this.state.sessions
      .filter(
        (item) => item.status === 'PLANNED' && item.scheduledFor.getTime() <= cutoff.getTime(),
      )
      .sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime())
      .map((session) => this.detail(session));
  }

  async countByStatus(userId: string): Promise<Record<WorkoutStatus, number>> {
    const counts = Object.fromEntries(WORKOUT_STATUSES.map((status) => [status, 0])) as Record<
      WorkoutStatus,
      number
    >;
    for (const session of this.state.sessions) {
      if (session.userId === userId) counts[session.status] += 1;
    }
    return counts;
  }
}

class MemoryScheduleRepository implements ScheduleRepository {
  constructor(private readonly state: MemoryState) {}

  private sorted(records: readonly ScheduleRecord[]): ScheduleRecord[] {
    return [...records].sort(
      (a, b) => a.weekday - b.weekday || a.localTime.localeCompare(b.localTime),
    );
  }

  async list(userId: string): Promise<ScheduleRecord[]> {
    return cloneAll(
      this.sorted(this.state.schedules.filter((item) => item.userId === userId)),
    );
  }

  async listEnabledForAllUsers(): Promise<ScheduleRecord[]> {
    return cloneAll(this.sorted(this.state.schedules.filter((item) => item.enabled)));
  }

  async findById(id: string): Promise<ScheduleRecord | null> {
    const found = this.state.schedules.find((item) => item.id === id);
    return found ? clone(found) : null;
  }

  async create(input: Omit<ScheduleRecord, 'id'>): Promise<ScheduleRecord> {
    const duplicate = this.state.schedules.find(
      (item) =>
        item.userId === input.userId &&
        item.weekday === input.weekday &&
        item.localTime === input.localTime,
    );
    if (duplicate) throw conflict('That workout day and time already exists.');

    const created: ScheduleRecord = { ...input, id: createId('sched') };
    this.state.schedules.push(created);
    return clone(created);
  }

  async update(
    id: string,
    input: Partial<Pick<ScheduleRecord, 'weekday' | 'localTime' | 'enabled'>>,
  ): Promise<ScheduleRecord> {
    const index = this.state.schedules.findIndex((item) => item.id === id);
    if (index === -1) throw notFound(`Schedule not found: ${id}`);

    const updated = { ...this.state.schedules[index]!, ...input };
    const duplicate = this.state.schedules.find(
      (item) =>
        item.id !== id &&
        item.userId === updated.userId &&
        item.weekday === updated.weekday &&
        item.localTime === updated.localTime,
    );
    if (duplicate) throw conflict('That workout day and time already exists.');

    this.state.schedules[index] = updated;
    return clone(updated);
  }

  async remove(id: string): Promise<void> {
    this.state.schedules = this.state.schedules.filter((item) => item.id !== id);
  }

  async replaceAll(
    userId: string,
    schedules: readonly Omit<ScheduleRecord, 'id' | 'userId'>[],
  ): Promise<ScheduleRecord[]> {
    this.state.schedules = this.state.schedules.filter((item) => item.userId !== userId);
    const created = schedules.map((schedule) => ({
      ...schedule,
      id: createId('sched'),
      userId,
    }));
    this.state.schedules.push(...created);
    return cloneAll(this.sorted(created));
  }
}

class MemoryActivityRepository implements ActivityRepository {
  constructor(private readonly state: MemoryState) {}

  async list(
    userId: string,
    options: { readonly since?: Date; readonly limit?: number } = {},
  ): Promise<ActivityRecord[]> {
    let records = this.state.activities.filter((item) => item.userId === userId);
    if (options.since) {
      records = records.filter(
        (item) => item.occurredAt.getTime() >= options.since!.getTime(),
      );
    }
    records = records.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
    if (options.limit !== undefined) records = records.slice(0, options.limit);
    return cloneAll(records);
  }

  async create(input: Omit<ActivityRecord, 'id'>): Promise<ActivityRecord> {
    const created: ActivityRecord = { ...input, id: createId('act') };
    this.state.activities.push(created);
    return clone(created);
  }

  async remove(id: string): Promise<void> {
    this.state.activities = this.state.activities.filter((item) => item.id !== id);
  }
}

class MemoryNotificationRepository implements NotificationRepository {
  constructor(private readonly state: MemoryState) {}

  async list(
    userId: string,
    options: { readonly limit?: number; readonly includeFuture?: boolean } = {},
  ): Promise<NotificationRecord[]> {
    const now = Date.now();
    let records = this.state.notifications.filter(
      (item) => item.userId === userId && item.cancelledAt === null,
    );

    if (!options.includeFuture) {
      // Only notifications that have actually fired are visible in the centre.
      records = records.filter(
        (item) => item.sentAt !== null || item.scheduledFor.getTime() <= now,
      );
    }

    records = records.sort((a, b) => b.scheduledFor.getTime() - a.scheduledFor.getTime());
    if (options.limit !== undefined) records = records.slice(0, options.limit);
    return cloneAll(records);
  }

  async countUnread(userId: string): Promise<number> {
    const visible = await this.list(userId);
    return visible.filter((item) => item.readAt === null).length;
  }

  async create(input: Omit<NotificationRecord, 'id' | 'createdAt'>): Promise<NotificationRecord> {
    if (input.workoutSessionId) {
      const duplicate = this.state.notifications.find(
        (item) =>
          item.workoutSessionId === input.workoutSessionId && item.type === input.type,
      );
      if (duplicate) throw conflict('That notification already exists for this workout.');
    }

    const created: NotificationRecord = {
      ...input,
      id: createId('notif'),
      createdAt: new Date(),
    };
    this.state.notifications.push(created);
    return clone(created);
  }

  async findForSession(
    workoutSessionId: string,
    type: NotificationType,
  ): Promise<NotificationRecord | null> {
    const found = this.state.notifications.find(
      (item) => item.workoutSessionId === workoutSessionId && item.type === type,
    );
    return found ? clone(found) : null;
  }

  async markRead(id: string, readAt: Date): Promise<NotificationRecord> {
    return this.patch(id, { readAt });
  }

  async markAllRead(userId: string, readAt: Date): Promise<number> {
    let count = 0;
    this.state.notifications = this.state.notifications.map((item) => {
      if (item.userId !== userId || item.readAt !== null || item.cancelledAt !== null) return item;
      count += 1;
      return { ...item, readAt };
    });
    return count;
  }

  async cancel(id: string, cancelledAt: Date): Promise<NotificationRecord> {
    return this.patch(id, { cancelledAt });
  }

  async cancelForSession(
    workoutSessionId: string,
    type: NotificationType,
    cancelledAt: Date,
  ): Promise<number> {
    let count = 0;
    this.state.notifications = this.state.notifications.map((item) => {
      const matches =
        item.workoutSessionId === workoutSessionId &&
        item.type === type &&
        item.sentAt === null &&
        item.cancelledAt === null;
      if (!matches) return item;
      count += 1;
      return { ...item, cancelledAt };
    });
    return count;
  }

  async listDue(now: Date, limit = 100): Promise<NotificationRecord[]> {
    return cloneAll(
      this.state.notifications
        .filter(
          (item) =>
            item.sentAt === null &&
            item.cancelledAt === null &&
            item.scheduledFor.getTime() <= now.getTime(),
        )
        .sort((a, b) => a.scheduledFor.getTime() - b.scheduledFor.getTime())
        .slice(0, limit),
    );
  }

  async markSent(id: string, sentAt: Date): Promise<NotificationRecord> {
    return this.patch(id, { sentAt });
  }

  private patch(id: string, changes: Partial<NotificationRecord>): NotificationRecord {
    const index = this.state.notifications.findIndex((item) => item.id === id);
    if (index === -1) throw notFound(`Notification not found: ${id}`);
    const updated = { ...this.state.notifications[index]!, ...changes };
    this.state.notifications[index] = updated;
    return clone(updated);
  }
}

export interface MemoryRepositories extends Repositories {
  /** Wipes everything back to a fresh library-only state. Test helper. */
  reset(): void;
}

export function createMemoryRepositories(): MemoryRepositories {
  const state = emptyState();

  const users = new MemoryUserRepository(state);
  const exercises = new MemoryExerciseRepository(state);
  const workouts = new MemoryWorkoutRepository(state);
  const schedules = new MemoryScheduleRepository(state);
  const activities = new MemoryActivityRepository(state);
  const notifications = new MemoryNotificationRepository(state);

  return {
    users,
    exercises,
    workouts,
    schedules,
    activities,
    notifications,
    driver: 'memory',
    reset() {
      // Repositories hold a reference to `state`, so it is mutated in place
      // rather than rebound - rebinding would leave them on the old object.
      Object.assign(state, emptyState());
    },
  };
}
