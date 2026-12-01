import type { Exercise, NotificationType, WorkoutStatus } from '@/types/domain';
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
} from './models';

/**
 * The storage port.
 *
 * Application services depend on this interface and nothing else, which is what
 * lets the project ship two drivers: Prisma/Postgres for real use, and an
 * in-process driver that makes the app runnable with zero setup and the
 * integration tests runnable with no database. See docs/database.md.
 */

export interface CreateUserInput {
  readonly email: string;
  readonly name?: string | null;
  readonly passwordHash?: string | null;
  readonly timezone?: string;
  readonly isDemo?: boolean;
}

export type UpdateUserInput = Partial<
  Pick<
    UserRecord,
    'name' | 'timezone' | 'onboardedAt' | 'themePreference' | 'aiProvider' | 'passwordHash'
  >
>;

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  findDemoUser(): Promise<UserRecord | null>;
  create(input: CreateUserInput): Promise<UserRecord>;
  update(id: string, input: UpdateUserInput): Promise<UserRecord>;

  getProfile(userId: string): Promise<UserProfileRecord | null>;
  upsertProfile(profile: UserProfileRecord): Promise<UserProfileRecord>;

  listEquipment(userId: string): Promise<EquipmentRecord[]>;
  /** Replaces the whole set, so onboarding and settings share one code path. */
  replaceEquipment(userId: string, equipmentTypes: readonly string[]): Promise<EquipmentRecord[]>;

  listRestrictions(userId: string): Promise<RestrictionRecord[]>;
  replaceRestrictions(
    userId: string,
    restrictions: readonly Omit<RestrictionRecord, 'id' | 'userId'>[],
  ): Promise<RestrictionRecord[]>;
}

export interface ExerciseRepository {
  listActive(): Promise<Exercise[]>;
  findBySlug(slug: string): Promise<Exercise | null>;
  listBySlugs(slugs: readonly string[]): Promise<Exercise[]>;
  /** Idempotent library sync, used by the seed script. */
  upsertMany(exercises: readonly Exercise[]): Promise<number>;
}

export interface CreateWorkoutInput {
  readonly session: Omit<WorkoutSessionRecord, 'id' | 'generatedAt'> & {
    readonly generatedAt?: Date;
  };
  readonly exercises: readonly Omit<
    WorkoutExerciseRecord,
    'id' | 'workoutSessionId' | 'completed' | 'completedAt'
  >[];
}

export interface ListWorkoutsOptions {
  readonly limit?: number;
  readonly statuses?: readonly WorkoutStatus[];
  readonly from?: Date;
  readonly to?: Date;
}

export interface WorkoutRepository {
  create(input: CreateWorkoutInput): Promise<WorkoutDetail>;
  findById(id: string): Promise<WorkoutDetail | null>;
  list(userId: string, options?: ListWorkoutsOptions): Promise<WorkoutDetail[]>;
  /** Newest first, used as engine history. */
  listRecent(userId: string, limit: number): Promise<WorkoutDetail[]>;
  /** The duplicate-generation guard. */
  findByScheduleSlot(
    userId: string,
    scheduleId: string | null,
    scheduledFor: Date,
  ): Promise<WorkoutDetail | null>;
  findNextPlanned(userId: string, after: Date): Promise<WorkoutDetail | null>;

  updateStatus(id: string, status: WorkoutStatus): Promise<WorkoutSessionRecord>;
  setExerciseCompletion(
    workoutSessionId: string,
    completedOrderNumbers: readonly number[],
    completedAt: Date,
  ): Promise<WorkoutExerciseRecord[]>;

  upsertLog(
    log: Omit<WorkoutLogRecord, 'id'> & { readonly id?: string },
  ): Promise<WorkoutLogRecord>;
  replaceCoverage(
    workoutSessionId: string,
    coverage: readonly MuscleCoverageRecord[],
  ): Promise<MuscleCoverageRecord[]>;

  /** Sessions whose status is still PLANNED and whose time has passed. */
  listUnloggedBefore(cutoff: Date): Promise<WorkoutDetail[]>;
  countByStatus(userId: string): Promise<Record<WorkoutStatus, number>>;
}

export interface ScheduleRepository {
  list(userId: string): Promise<ScheduleRecord[]>;
  listEnabledForAllUsers(): Promise<ScheduleRecord[]>;
  findById(id: string): Promise<ScheduleRecord | null>;
  create(input: Omit<ScheduleRecord, 'id'>): Promise<ScheduleRecord>;
  update(
    id: string,
    input: Partial<Pick<ScheduleRecord, 'weekday' | 'localTime' | 'enabled'>>,
  ): Promise<ScheduleRecord>;
  remove(id: string): Promise<void>;
  replaceAll(
    userId: string,
    schedules: readonly Omit<ScheduleRecord, 'id' | 'userId'>[],
  ): Promise<ScheduleRecord[]>;
}

export interface ActivityRepository {
  list(
    userId: string,
    options?: { readonly since?: Date; readonly limit?: number },
  ): Promise<ActivityRecord[]>;
  create(input: Omit<ActivityRecord, 'id'>): Promise<ActivityRecord>;
  remove(id: string): Promise<void>;
}

export interface NotificationRepository {
  list(
    userId: string,
    options?: { readonly limit?: number; readonly includeFuture?: boolean },
  ): Promise<NotificationRecord[]>;
  countUnread(userId: string): Promise<number>;
  create(input: Omit<NotificationRecord, 'id' | 'createdAt'>): Promise<NotificationRecord>;
  findForSession(
    workoutSessionId: string,
    type: NotificationType,
  ): Promise<NotificationRecord | null>;
  markRead(id: string, readAt: Date): Promise<NotificationRecord>;
  markAllRead(userId: string, readAt: Date): Promise<number>;
  /** Suppresses a pending notification; already-sent ones are left alone. */
  cancel(id: string, cancelledAt: Date): Promise<NotificationRecord>;
  cancelForSession(
    workoutSessionId: string,
    type: NotificationType,
    cancelledAt: Date,
  ): Promise<number>;
  /** Due, not sent and not cancelled. The scheduler's work queue. */
  listDue(now: Date, limit?: number): Promise<NotificationRecord[]>;
  markSent(id: string, sentAt: Date): Promise<NotificationRecord>;
}

export interface Repositories {
  readonly users: UserRepository;
  readonly exercises: ExerciseRepository;
  readonly workouts: WorkoutRepository;
  readonly schedules: ScheduleRepository;
  readonly activities: ActivityRepository;
  readonly notifications: NotificationRepository;
  /** Identifies the active driver, for diagnostics and the settings page. */
  readonly driver: 'postgres' | 'memory';
}
