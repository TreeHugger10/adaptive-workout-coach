import { Prisma, type PrismaClient } from '@prisma/client';
import { AppError, conflict, notFound } from '@/lib/errors';
import {
  activityIntensitySchema,
  activityTypeSchema,
  aiProviderSchema,
  cardioPatternSchema,
  coerceEnum,
  coerceEnumArray,
  coerceNullableEnum,
  coreCategorySchema,
  difficultySchema,
  distanceUnitSchema,
  equipmentTypeSchema,
  exerciseCategorySchema,
  lateralitySchema,
  loadModeSchema,
  logOutcomeSchema,
  muscleGroupSchema,
  restrictionKindSchema,
  runnerSupportSchema,
  themePreferenceSchema,
  trainingGoalSchema,
  weekdaySchema,
  workoutStyleSchema,
} from '@/lib/validation/domain';
import {
  WORKOUT_STATUSES,
  type Exercise,
  type NotificationType,
  type Weekday,
  type WorkoutStatus,
} from '@/types/domain';
import type {
  ActivityRecord,
  CardioPattern,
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
 * Prisma/Postgres storage driver.
 *
 * The only module in the application that knows Prisma exists. Rows are mapped
 * onto the domain records in `../ports/models`, and every vocabulary field is
 * validated on the way out, so a stale row from an older library version
 * degrades gracefully instead of poisoning the engine.
 */

/* --------------------------------------------------------------- mapping */

type UserRow = Prisma.UserGetPayload<object>;
type ProfileRow = Prisma.UserProfileGetPayload<object>;
type ExerciseRow = Prisma.ExerciseGetPayload<object>;
type SessionRow = Prisma.WorkoutSessionGetPayload<object>;
type WorkoutExerciseRow = Prisma.WorkoutExerciseGetPayload<object>;
type LogRow = Prisma.WorkoutLogGetPayload<object>;
type CoverageRow = Prisma.MuscleCoverageGetPayload<object>;
type ScheduleRow = Prisma.WorkoutScheduleGetPayload<object>;
type ActivityRow = Prisma.ActivityLogGetPayload<object>;
type NotificationRow = Prisma.NotificationGetPayload<object>;

function toUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.passwordHash,
    timezone: row.timezone,
    isDemo: row.isDemo,
    onboardedAt: row.onboardedAt,
    themePreference: coerceEnum(themePreferenceSchema, row.themePreference, 'system'),
    aiProvider: coerceEnum(aiProviderSchema, row.aiProvider, 'deterministic'),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toCardioPattern(value: Prisma.JsonValue | null): CardioPattern | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const parsed = cardioPatternSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

function toProfile(row: ProfileRow): UserProfileRecord {
  return {
    userId: row.userId,
    sessionMinutes: row.sessionMinutes,
    workoutStyle: coerceEnum(workoutStyleSchema, row.workoutStyle, 'flexible_pool'),
    goals: coerceEnumArray(trainingGoalSchema, row.goals),
    weeklyFrequency: row.weeklyFrequency,
    runs: row.runs,
    cardioPattern: toCardioPattern(row.cardioPattern),
    notes: row.notes,
  };
}

function toExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: coerceEnum(exerciseCategorySchema, row.category, 'core'),
    family: row.family,
    equipment: coerceEnumArray(equipmentTypeSchema, row.equipment),
    primaryMuscles: coerceEnumArray(muscleGroupSchema, row.primaryMuscles),
    secondaryMuscles: coerceEnumArray(muscleGroupSchema, row.secondaryMuscles),
    laterality: coerceEnum(lateralitySchema, row.laterality, 'bilateral'),
    loadMode: coerceEnum(loadModeSchema, row.loadMode, 'reps'),
    runnerSupport: coerceEnum(runnerSupportSchema, row.runnerSupport, 'none'),
    coreCategory: coerceNullableEnum(coreCategorySchema, row.coreCategory),
    difficulty: coerceEnum(difficultySchema, row.difficulty, 'beginner'),
    instructions: row.instructions,
    defaultSets: row.defaultSets,
    defaultReps: row.defaultReps,
    active: row.active,
  };
}

function toSession(row: SessionRow): WorkoutSessionRecord {
  return {
    id: row.id,
    userId: row.userId,
    scheduledFor: row.scheduledFor,
    generatedAt: row.generatedAt,
    status: row.status,
    title: row.title,
    reasoningSummary: row.reasoningSummary,
    focusMuscleGroups: coerceEnumArray(muscleGroupSchema, row.focusMuscleGroups),
    targetMin: row.targetMin,
    targetMax: row.targetMax,
    source: coerceEnum(aiProviderSchema, row.source, 'deterministic'),
    sessionMinutes: row.sessionMinutes,
    scheduleId: row.scheduleId,
  };
}

function toWorkoutExercise(row: WorkoutExerciseRow): WorkoutExerciseRecord {
  return {
    id: row.id,
    workoutSessionId: row.workoutSessionId,
    exerciseId: row.exerciseId,
    orderNumber: row.orderNumber,
    sets: row.sets,
    reps: row.reps,
    completed: row.completed,
    completedAt: row.completedAt,
  };
}

function toLog(row: LogRow): WorkoutLogRecord {
  return {
    id: row.id,
    workoutSessionId: row.workoutSessionId,
    completedAt: row.completedAt,
    notes: row.notes,
    perceivedDifficulty: row.perceivedDifficulty,
    durationMinutes: row.durationMinutes,
    outcome: coerceEnum(logOutcomeSchema, row.outcome, 'completed'),
    analysisSummary: row.analysisSummary,
    analysisSource: coerceNullableEnum(aiProviderSchema, row.analysisSource),
  };
}

function toCoverage(row: CoverageRow): MuscleCoverageRecord {
  return {
    workoutSessionId: row.workoutSessionId,
    muscleGroup: coerceEnum(muscleGroupSchema, row.muscleGroup, 'core'),
    coverageValue: row.coverageValue,
  };
}

/** Weekday is a numeric domain value, so it gets its own lenient coercion. */
function toWeekday(value: number): Weekday {
  const parsed = weekdaySchema.safeParse(value);
  return parsed.success ? parsed.data : 0;
}

function toSchedule(row: ScheduleRow): ScheduleRecord {
  return {
    id: row.id,
    userId: row.userId,
    weekday: toWeekday(row.weekday),
    localTime: row.localTime,
    enabled: row.enabled,
  };
}

function toActivity(row: ActivityRow): ActivityRecord {
  return {
    id: row.id,
    userId: row.userId,
    activityType: coerceEnum(activityTypeSchema, row.activityType, 'other'),
    occurredAt: row.occurredAt,
    durationMinutes: row.durationMinutes,
    distanceValue: row.distanceValue,
    distanceUnit: coerceNullableEnum(distanceUnitSchema, row.distanceUnit),
    intensity: coerceEnum(activityIntensitySchema, row.intensity, 'moderate'),
    notes: row.notes,
  };
}

function toNotification(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    channel: row.channel,
    title: row.title,
    message: row.message,
    scheduledFor: row.scheduledFor,
    sentAt: row.sentAt,
    readAt: row.readAt,
    cancelledAt: row.cancelledAt,
    workoutSessionId: row.workoutSessionId,
    createdAt: row.createdAt,
  };
}

const DETAIL_INCLUDE = {
  exercises: { orderBy: { orderNumber: 'asc' } },
  log: true,
  coverage: true,
} as const;

type DetailRow = Prisma.WorkoutSessionGetPayload<{ include: typeof DETAIL_INCLUDE }>;

function toDetail(row: DetailRow): WorkoutDetail {
  return {
    session: toSession(row),
    exercises: row.exercises.map(toWorkoutExercise),
    log: row.log ? toLog(row.log) : null,
    coverage: row.coverage.map(toCoverage),
  };
}

/* ------------------------------------------------------------ error mapping */

/** Turns Prisma's error codes into the app's own taxonomy. */
function mapPrismaError(error: unknown, context: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      throw conflict(`${context}: unique constraint violated`);
    }
    if (error.code === 'P2025') {
      throw notFound(`${context}: record not found`);
    }
  }
  if (error instanceof AppError) throw error;
  throw new AppError('DATABASE', `${context} failed`, { cause: error });
}

async function guard<T>(context: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    return mapPrismaError(error, context);
  }
}

/* ------------------------------------------------------------- repositories */

class PrismaUserRepository implements UserRepository {
  constructor(private readonly db: PrismaClient) {}

  async findById(id: string): Promise<UserRecord | null> {
    const row = await guard('findById', () => this.db.user.findUnique({ where: { id } }));
    return row ? toUser(row) : null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const row = await guard('findByEmail', () =>
      this.db.user.findUnique({ where: { email: email.trim().toLowerCase() } }),
    );
    return row ? toUser(row) : null;
  }

  async findDemoUser(): Promise<UserRecord | null> {
    const row = await guard('findDemoUser', () =>
      this.db.user.findFirst({ where: { isDemo: true }, orderBy: { createdAt: 'asc' } }),
    );
    return row ? toUser(row) : null;
  }

  async create(input: CreateUserInput): Promise<UserRecord> {
    const row = await guard('createUser', () =>
      this.db.user.create({
        data: {
          email: input.email.trim().toLowerCase(),
          name: input.name ?? null,
          passwordHash: input.passwordHash ?? null,
          timezone: input.timezone ?? 'UTC',
          isDemo: input.isDemo ?? false,
        },
      }),
    );
    return toUser(row);
  }

  async update(id: string, input: UpdateUserInput): Promise<UserRecord> {
    const row = await guard('updateUser', () =>
      this.db.user.update({ where: { id }, data: input }),
    );
    return toUser(row);
  }

  async getProfile(userId: string): Promise<UserProfileRecord | null> {
    const row = await guard('getProfile', () =>
      this.db.userProfile.findUnique({ where: { userId } }),
    );
    return row ? toProfile(row) : null;
  }

  async upsertProfile(profile: UserProfileRecord): Promise<UserProfileRecord> {
    const data = {
      sessionMinutes: profile.sessionMinutes,
      workoutStyle: profile.workoutStyle,
      goals: [...profile.goals],
      weeklyFrequency: profile.weeklyFrequency,
      runs: profile.runs,
      // CardioPattern is a closed interface, so it lacks the index signature
      // Prisma's JSON input type wants. It is validated by `cardioPatternSchema`
      // before reaching here, so the round-trip through `unknown` is safe.
      cardioPattern: (profile.cardioPattern === null
        ? Prisma.DbNull
        : (profile.cardioPattern as unknown as Prisma.InputJsonValue)) as Prisma.InputJsonValue,
      notes: profile.notes,
    };

    const row = await guard('upsertProfile', () =>
      this.db.userProfile.upsert({
        where: { userId: profile.userId },
        create: { userId: profile.userId, ...data },
        update: data,
      }),
    );
    return toProfile(row);
  }

  async listEquipment(userId: string): Promise<EquipmentRecord[]> {
    const rows = await guard('listEquipment', () =>
      this.db.userEquipment.findMany({ where: { userId }, orderBy: { equipmentType: 'asc' } }),
    );
    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      equipmentType: coerceEnum(equipmentTypeSchema, row.equipmentType, 'bodyweight'),
    }));
  }

  async replaceEquipment(
    userId: string,
    equipmentTypes: readonly string[],
  ): Promise<EquipmentRecord[]> {
    const unique = [...new Set(equipmentTypes)];
    await guard('replaceEquipment', () =>
      this.db.$transaction([
        this.db.userEquipment.deleteMany({ where: { userId } }),
        this.db.userEquipment.createMany({
          data: unique.map((equipmentType) => ({ userId, equipmentType })),
        }),
      ]),
    );
    return this.listEquipment(userId);
  }

  async listRestrictions(userId: string): Promise<RestrictionRecord[]> {
    const rows = await guard('listRestrictions', () =>
      this.db.exerciseRestriction.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
    );
    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      exerciseId: row.exerciseId,
      restrictionText: row.restrictionText,
      kind: coerceEnum(restrictionKindSchema, row.kind, 'dislike'),
    }));
  }

  async replaceRestrictions(
    userId: string,
    restrictions: readonly Omit<RestrictionRecord, 'id' | 'userId'>[],
  ): Promise<RestrictionRecord[]> {
    await guard('replaceRestrictions', () =>
      this.db.$transaction([
        this.db.exerciseRestriction.deleteMany({ where: { userId } }),
        this.db.exerciseRestriction.createMany({
          data: restrictions.map((restriction) => ({
            userId,
            exerciseId: restriction.exerciseId,
            restrictionText: restriction.restrictionText,
            kind: restriction.kind,
          })),
        }),
      ]),
    );
    return this.listRestrictions(userId);
  }
}

class PrismaExerciseRepository implements ExerciseRepository {
  constructor(private readonly db: PrismaClient) {}

  async listActive(): Promise<Exercise[]> {
    const rows = await guard('listActiveExercises', () =>
      this.db.exercise.findMany({ where: { active: true }, orderBy: { id: 'asc' } }),
    );
    return rows.map(toExercise);
  }

  async findBySlug(slug: string): Promise<Exercise | null> {
    const row = await guard('findExercise', () =>
      this.db.exercise.findUnique({ where: { slug } }),
    );
    return row ? toExercise(row) : null;
  }

  async listBySlugs(slugs: readonly string[]): Promise<Exercise[]> {
    if (slugs.length === 0) return [];
    const rows = await guard('listExercisesBySlugs', () =>
      this.db.exercise.findMany({ where: { slug: { in: [...slugs] } } }),
    );
    return rows.map(toExercise);
  }

  async upsertMany(exercises: readonly Exercise[]): Promise<number> {
    await guard('upsertExercises', () =>
      this.db.$transaction(
        exercises.map((exercise) => {
          const data = {
            slug: exercise.slug,
            name: exercise.name,
            category: exercise.category,
            family: exercise.family,
            equipment: [...exercise.equipment],
            primaryMuscles: [...exercise.primaryMuscles],
            secondaryMuscles: [...exercise.secondaryMuscles],
            laterality: exercise.laterality,
            loadMode: exercise.loadMode,
            runnerSupport: exercise.runnerSupport,
            coreCategory: exercise.coreCategory,
            difficulty: exercise.difficulty,
            instructions: exercise.instructions,
            defaultSets: exercise.defaultSets,
            defaultReps: exercise.defaultReps,
            active: exercise.active,
          };
          return this.db.exercise.upsert({
            where: { id: exercise.id },
            create: { id: exercise.id, ...data },
            update: data,
          });
        }),
      ),
    );
    return exercises.length;
  }
}

class PrismaWorkoutRepository implements WorkoutRepository {
  constructor(private readonly db: PrismaClient) {}

  async create(input: CreateWorkoutInput): Promise<WorkoutDetail> {
    const { session, exercises } = input;
    const row = await guard('createWorkout', () =>
      this.db.workoutSession.create({
        data: {
          userId: session.userId,
          scheduledFor: session.scheduledFor,
          generatedAt: session.generatedAt ?? new Date(),
          status: session.status,
          title: session.title,
          reasoningSummary: session.reasoningSummary,
          focusMuscleGroups: [...session.focusMuscleGroups],
          targetMin: session.targetMin,
          targetMax: session.targetMax,
          source: session.source,
          sessionMinutes: session.sessionMinutes,
          scheduleId: session.scheduleId,
          exercises: {
            create: exercises.map((exercise) => ({
              exerciseId: exercise.exerciseId,
              orderNumber: exercise.orderNumber,
              sets: exercise.sets,
              reps: exercise.reps,
            })),
          },
        },
        include: DETAIL_INCLUDE,
      }),
    );
    return toDetail(row);
  }

  async findById(id: string): Promise<WorkoutDetail | null> {
    const row = await guard('findWorkout', () =>
      this.db.workoutSession.findUnique({ where: { id }, include: DETAIL_INCLUDE }),
    );
    return row ? toDetail(row) : null;
  }

  async list(userId: string, options: ListWorkoutsOptions = {}): Promise<WorkoutDetail[]> {
    const rows = await guard('listWorkouts', () =>
      this.db.workoutSession.findMany({
        where: {
          userId,
          ...(options.statuses ? { status: { in: [...options.statuses] } } : {}),
          ...(options.from || options.to
            ? {
                scheduledFor: {
                  ...(options.from ? { gte: options.from } : {}),
                  ...(options.to ? { lt: options.to } : {}),
                },
              }
            : {}),
        },
        orderBy: { scheduledFor: 'desc' },
        ...(options.limit === undefined ? {} : { take: options.limit }),
        include: DETAIL_INCLUDE,
      }),
    );
    return rows.map(toDetail);
  }

  async listRecent(userId: string, limit: number): Promise<WorkoutDetail[]> {
    return this.list(userId, { limit, statuses: ['COMPLETED', 'PARTIAL', 'SKIPPED'] });
  }

  async findByScheduleSlot(
    userId: string,
    scheduleId: string | null,
    scheduledFor: Date,
  ): Promise<WorkoutDetail | null> {
    const row = await guard('findByScheduleSlot', () =>
      this.db.workoutSession.findFirst({
        where: { userId, scheduleId, scheduledFor },
        include: DETAIL_INCLUDE,
      }),
    );
    return row ? toDetail(row) : null;
  }

  async findNextPlanned(userId: string, after: Date): Promise<WorkoutDetail | null> {
    const row = await guard('findNextPlanned', () =>
      this.db.workoutSession.findFirst({
        where: { userId, status: 'PLANNED', scheduledFor: { gte: after } },
        orderBy: { scheduledFor: 'asc' },
        include: DETAIL_INCLUDE,
      }),
    );
    return row ? toDetail(row) : null;
  }

  async updateStatus(id: string, status: WorkoutStatus): Promise<WorkoutSessionRecord> {
    const row = await guard('updateWorkoutStatus', () =>
      this.db.workoutSession.update({ where: { id }, data: { status } }),
    );
    return toSession(row);
  }

  async setExerciseCompletion(
    workoutSessionId: string,
    completedOrderNumbers: readonly number[],
    completedAt: Date,
  ): Promise<WorkoutExerciseRecord[]> {
    const completed = [...new Set(completedOrderNumbers)];

    await guard('setExerciseCompletion', () =>
      this.db.$transaction([
        this.db.workoutExercise.updateMany({
          where: { workoutSessionId, orderNumber: { notIn: completed } },
          data: { completed: false, completedAt: null },
        }),
        this.db.workoutExercise.updateMany({
          where: { workoutSessionId, orderNumber: { in: completed } },
          data: { completed: true, completedAt },
        }),
      ]),
    );

    const rows = await guard('listWorkoutExercises', () =>
      this.db.workoutExercise.findMany({
        where: { workoutSessionId },
        orderBy: { orderNumber: 'asc' },
      }),
    );
    return rows.map(toWorkoutExercise);
  }

  async upsertLog(
    log: Omit<WorkoutLogRecord, 'id'> & { readonly id?: string },
  ): Promise<WorkoutLogRecord> {
    const data = {
      completedAt: log.completedAt,
      notes: log.notes,
      perceivedDifficulty: log.perceivedDifficulty,
      durationMinutes: log.durationMinutes,
      outcome: log.outcome,
      analysisSummary: log.analysisSummary,
      analysisSource: log.analysisSource,
    };

    const row = await guard('upsertWorkoutLog', () =>
      this.db.workoutLog.upsert({
        where: { workoutSessionId: log.workoutSessionId },
        create: { workoutSessionId: log.workoutSessionId, ...data },
        update: data,
      }),
    );
    return toLog(row);
  }

  async replaceCoverage(
    workoutSessionId: string,
    coverage: readonly MuscleCoverageRecord[],
  ): Promise<MuscleCoverageRecord[]> {
    await guard('replaceCoverage', () =>
      this.db.$transaction([
        this.db.muscleCoverage.deleteMany({ where: { workoutSessionId } }),
        this.db.muscleCoverage.createMany({
          data: coverage.map((item) => ({
            workoutSessionId,
            muscleGroup: item.muscleGroup,
            coverageValue: item.coverageValue,
          })),
        }),
      ]),
    );
    return [...coverage];
  }

  async listUnloggedBefore(cutoff: Date): Promise<WorkoutDetail[]> {
    const rows = await guard('listUnloggedBefore', () =>
      this.db.workoutSession.findMany({
        where: { status: 'PLANNED', scheduledFor: { lte: cutoff } },
        orderBy: { scheduledFor: 'asc' },
        include: DETAIL_INCLUDE,
      }),
    );
    return rows.map(toDetail);
  }

  async countByStatus(userId: string): Promise<Record<WorkoutStatus, number>> {
    const grouped = await guard('countByStatus', () =>
      this.db.workoutSession.groupBy({
        by: ['status'],
        where: { userId },
        _count: { _all: true },
      }),
    );

    const counts = Object.fromEntries(WORKOUT_STATUSES.map((status) => [status, 0])) as Record<
      WorkoutStatus,
      number
    >;
    for (const group of grouped) counts[group.status] = group._count._all;
    return counts;
  }
}

class PrismaScheduleRepository implements ScheduleRepository {
  constructor(private readonly db: PrismaClient) {}

  private readonly orderBy = [{ weekday: 'asc' }, { localTime: 'asc' }] as const;

  async list(userId: string): Promise<ScheduleRecord[]> {
    const rows = await guard('listSchedules', () =>
      this.db.workoutSchedule.findMany({ where: { userId }, orderBy: [...this.orderBy] }),
    );
    return rows.map(toSchedule);
  }

  async listEnabledForAllUsers(): Promise<ScheduleRecord[]> {
    const rows = await guard('listEnabledSchedules', () =>
      this.db.workoutSchedule.findMany({ where: { enabled: true }, orderBy: [...this.orderBy] }),
    );
    return rows.map(toSchedule);
  }

  async findById(id: string): Promise<ScheduleRecord | null> {
    const row = await guard('findSchedule', () =>
      this.db.workoutSchedule.findUnique({ where: { id } }),
    );
    return row ? toSchedule(row) : null;
  }

  async create(input: Omit<ScheduleRecord, 'id'>): Promise<ScheduleRecord> {
    const row = await guard('createSchedule', () =>
      this.db.workoutSchedule.create({
        data: {
          userId: input.userId,
          weekday: input.weekday,
          localTime: input.localTime,
          enabled: input.enabled,
        },
      }),
    );
    return toSchedule(row);
  }

  async update(
    id: string,
    input: Partial<Pick<ScheduleRecord, 'weekday' | 'localTime' | 'enabled'>>,
  ): Promise<ScheduleRecord> {
    const row = await guard('updateSchedule', () =>
      this.db.workoutSchedule.update({ where: { id }, data: input }),
    );
    return toSchedule(row);
  }

  async remove(id: string): Promise<void> {
    await guard('removeSchedule', () => this.db.workoutSchedule.delete({ where: { id } }));
  }

  async replaceAll(
    userId: string,
    schedules: readonly Omit<ScheduleRecord, 'id' | 'userId'>[],
  ): Promise<ScheduleRecord[]> {
    await guard('replaceSchedules', () =>
      this.db.$transaction([
        this.db.workoutSchedule.deleteMany({ where: { userId } }),
        this.db.workoutSchedule.createMany({
          data: schedules.map((schedule) => ({
            userId,
            weekday: schedule.weekday,
            localTime: schedule.localTime,
            enabled: schedule.enabled,
          })),
        }),
      ]),
    );
    return this.list(userId);
  }
}

class PrismaActivityRepository implements ActivityRepository {
  constructor(private readonly db: PrismaClient) {}

  async list(
    userId: string,
    options: { readonly since?: Date; readonly limit?: number } = {},
  ): Promise<ActivityRecord[]> {
    const rows = await guard('listActivities', () =>
      this.db.activityLog.findMany({
        where: {
          userId,
          ...(options.since ? { occurredAt: { gte: options.since } } : {}),
        },
        orderBy: { occurredAt: 'desc' },
        ...(options.limit === undefined ? {} : { take: options.limit }),
      }),
    );
    return rows.map(toActivity);
  }

  async create(input: Omit<ActivityRecord, 'id'>): Promise<ActivityRecord> {
    const row = await guard('createActivity', () =>
      this.db.activityLog.create({
        data: {
          userId: input.userId,
          activityType: input.activityType,
          occurredAt: input.occurredAt,
          durationMinutes: input.durationMinutes,
          distanceValue: input.distanceValue,
          distanceUnit: input.distanceUnit,
          intensity: input.intensity,
          notes: input.notes,
        },
      }),
    );
    return toActivity(row);
  }

  async remove(id: string): Promise<void> {
    await guard('removeActivity', () => this.db.activityLog.delete({ where: { id } }));
  }
}

class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly db: PrismaClient) {}

  async list(
    userId: string,
    options: { readonly limit?: number; readonly includeFuture?: boolean } = {},
  ): Promise<NotificationRecord[]> {
    const rows = await guard('listNotifications', () =>
      this.db.notification.findMany({
        where: {
          userId,
          cancelledAt: null,
          ...(options.includeFuture
            ? {}
            : { OR: [{ sentAt: { not: null } }, { scheduledFor: { lte: new Date() } }] }),
        },
        orderBy: { scheduledFor: 'desc' },
        ...(options.limit === undefined ? {} : { take: options.limit }),
      }),
    );
    return rows.map(toNotification);
  }

  async countUnread(userId: string): Promise<number> {
    return guard('countUnread', () =>
      this.db.notification.count({
        where: {
          userId,
          cancelledAt: null,
          readAt: null,
          OR: [{ sentAt: { not: null } }, { scheduledFor: { lte: new Date() } }],
        },
      }),
    );
  }

  async create(input: Omit<NotificationRecord, 'id' | 'createdAt'>): Promise<NotificationRecord> {
    const row = await guard('createNotification', () =>
      this.db.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          channel: input.channel,
          title: input.title,
          message: input.message,
          scheduledFor: input.scheduledFor,
          sentAt: input.sentAt,
          readAt: input.readAt,
          cancelledAt: input.cancelledAt,
          workoutSessionId: input.workoutSessionId,
        },
      }),
    );
    return toNotification(row);
  }

  async findForSession(
    workoutSessionId: string,
    type: NotificationType,
  ): Promise<NotificationRecord | null> {
    const row = await guard('findNotificationForSession', () =>
      this.db.notification.findFirst({ where: { workoutSessionId, type } }),
    );
    return row ? toNotification(row) : null;
  }

  async markRead(id: string, readAt: Date): Promise<NotificationRecord> {
    const row = await guard('markNotificationRead', () =>
      this.db.notification.update({ where: { id }, data: { readAt } }),
    );
    return toNotification(row);
  }

  async markAllRead(userId: string, readAt: Date): Promise<number> {
    const result = await guard('markAllNotificationsRead', () =>
      this.db.notification.updateMany({
        where: { userId, readAt: null, cancelledAt: null },
        data: { readAt },
      }),
    );
    return result.count;
  }

  async cancel(id: string, cancelledAt: Date): Promise<NotificationRecord> {
    const row = await guard('cancelNotification', () =>
      this.db.notification.update({ where: { id }, data: { cancelledAt } }),
    );
    return toNotification(row);
  }

  async cancelForSession(
    workoutSessionId: string,
    type: NotificationType,
    cancelledAt: Date,
  ): Promise<number> {
    const result = await guard('cancelNotificationsForSession', () =>
      this.db.notification.updateMany({
        where: { workoutSessionId, type, sentAt: null, cancelledAt: null },
        data: { cancelledAt },
      }),
    );
    return result.count;
  }

  async listDue(now: Date, limit = 100): Promise<NotificationRecord[]> {
    const rows = await guard('listDueNotifications', () =>
      this.db.notification.findMany({
        where: { sentAt: null, cancelledAt: null, scheduledFor: { lte: now } },
        orderBy: { scheduledFor: 'asc' },
        take: limit,
      }),
    );
    return rows.map(toNotification);
  }

  async markSent(id: string, sentAt: Date): Promise<NotificationRecord> {
    const row = await guard('markNotificationSent', () =>
      this.db.notification.update({ where: { id }, data: { sentAt } }),
    );
    return toNotification(row);
  }
}

export function createPrismaRepositories(db: PrismaClient): Repositories {
  return {
    users: new PrismaUserRepository(db),
    exercises: new PrismaExerciseRepository(db),
    workouts: new PrismaWorkoutRepository(db),
    schedules: new PrismaScheduleRepository(db),
    activities: new PrismaActivityRepository(db),
    notifications: new PrismaNotificationRepository(db),
    driver: 'postgres',
  };
}
