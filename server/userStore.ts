import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import type { Pool as PgPool } from 'pg';
import type {
  ChapterProgress,
  ExamQuestion,
  MistakeRecord,
  MockExamAttempt,
  StudentProfile,
  UserAnswerValue,
} from '../src/types/curriculum.ts';
import { EXCLUDED_CHAPTER_IDS } from '../src/data/curriculum.ts';
import { gradeQuestion } from '../src/lib/examEngine.ts';

const { Pool } = pg;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

export interface UserProgressRecord {
  username: string;
  display_name: string;
  progress: StudentProfile;
  updated_at: string;
}

interface JsonUsersFile {
  version: number;
  users: Record<string, UserProgressRecord>;
}

export interface UserStoreOptions {
  databaseUrl?: string;
  jsonFilePath?: string;
}

export function normalizeUsername(rawName: string): string {
  return rawName.trim().toLowerCase();
}

export function validateLoginName(rawName: unknown): {
  valid: boolean;
  error?: string;
  displayName: string;
  username: string;
} {
  if (typeof rawName !== 'string') {
    return {
      valid: false,
      error: 'Խնդրում ենք մուտքագրել Ձեր անունը։',
      displayName: '',
      username: '',
    };
  }

  const displayName = rawName.trim();
  if (displayName.length < 2) {
    return {
      valid: false,
      error: 'Խնդրում ենք մուտքագրել առնվազն 2 նիշից բաղկացած անուն։',
      displayName,
      username: '',
    };
  }

  if (displayName.length > 60) {
    return {
      valid: false,
      error: 'Անունը չի կարող գերազանցել 60 նիշը։',
      displayName,
      username: '',
    };
  }

  if (CONTROL_CHAR_REGEX.test(displayName)) {
    return {
      valid: false,
      error: 'Անունը պարունակում է անթույլատրելի նիշեր։',
      displayName,
      username: '',
    };
  }

  const username = normalizeUsername(displayName);
  if (!username || FORBIDDEN_KEYS.has(username)) {
    return {
      valid: false,
      error: 'Խնդրում ենք ընտրել այլ անուն։',
      displayName,
      username: '',
    };
  }

  return { valid: true, displayName, username };
}

export function createEmptyStudentProfile(
  username: string,
  displayName: string,
): StudentProfile {
  const now = new Date().toISOString();
  return {
    slug: username,
    displayName,
    createdAt: now,
    lastActiveAt: now,
    totalAnswered: 0,
    totalCorrect: 0,
    totalPointsEarned: 0,
    totalPointsPossible: 0,
    chapterProgress: {},
    mistakes: {},
    examHistory: [],
    aiGeneratedQuestions: [],
  };
}

export function sanitizeStudentProfile(profile: StudentProfile): boolean {
  let changed = false;

  for (const chId of Object.keys(profile.chapterProgress)) {
    if (FORBIDDEN_KEYS.has(chId) || EXCLUDED_CHAPTER_IDS.has(chId)) {
      delete profile.chapterProgress[chId];
      changed = true;
    }
  }

  for (const [qId, record] of Object.entries(profile.mistakes)) {
    if (
      FORBIDDEN_KEYS.has(qId) ||
      !record?.questionSnapshot ||
      EXCLUDED_CHAPTER_IDS.has(record.questionSnapshot.chapterId)
    ) {
      delete profile.mistakes[qId];
      changed = true;
    }
  }

  const filteredAi = profile.aiGeneratedQuestions
    .filter((q) => q && typeof q.chapterId === 'string' && !EXCLUDED_CHAPTER_IDS.has(q.chapterId))
    .slice(0, 80);
  if (filteredAi.length !== profile.aiGeneratedQuestions.length) {
    profile.aiGeneratedQuestions = filteredAi;
    changed = true;
  }

  if (profile.examHistory.length > 50) {
    profile.examHistory = profile.examHistory.slice(0, 50);
    changed = true;
  }

  return changed;
}

function asNonNegativeNumber(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : fallback;
}

function asIsoString(val: unknown, fallback: string): string {
  return typeof val === 'string' && val.trim().length > 0 ? val : fallback;
}

export function normalizeProgressPayload(
  username: string,
  displayName: string,
  raw: unknown,
): StudentProfile {
  const now = new Date().toISOString();
  const base = createEmptyStudentProfile(username, displayName);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const src = raw as Record<string, unknown>;

  const chapterProgress: Record<string, ChapterProgress> = {};
  if (src.chapterProgress && typeof src.chapterProgress === 'object' && !Array.isArray(src.chapterProgress)) {
    for (const [key, val] of Object.entries(src.chapterProgress as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key) || EXCLUDED_CHAPTER_IDS.has(key)) continue;
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const item = val as Record<string, unknown>;
      chapterProgress[key] = {
        chapterId: typeof item.chapterId === 'string' ? item.chapterId : key,
        answeredIds: Array.isArray(item.answeredIds)
          ? item.answeredIds.filter((id): id is string => typeof id === 'string')
          : [],
        correctIds: Array.isArray(item.correctIds)
          ? item.correctIds.filter((id): id is string => typeof id === 'string')
          : [],
        attempts: asNonNegativeNumber(item.attempts, 0),
        lastPracticedAt: asIsoString(item.lastPracticedAt, now),
      };
    }
  }

  const mistakes: Record<string, MistakeRecord> = {};
  if (src.mistakes && typeof src.mistakes === 'object' && !Array.isArray(src.mistakes)) {
    for (const [key, val] of Object.entries(src.mistakes as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const rec = val as Partial<MistakeRecord>;
      if (!rec.questionSnapshot || typeof rec.questionSnapshot.chapterId !== 'string') continue;
      if (EXCLUDED_CHAPTER_IDS.has(rec.questionSnapshot.chapterId)) continue;
      mistakes[key] = {
        questionId: typeof rec.questionId === 'string' ? rec.questionId : key,
        questionSnapshot: rec.questionSnapshot,
        lastWrongAnswer: rec.lastWrongAnswer ?? { type: 'matching', pairs: {} },
        wrongCount: Math.max(1, asNonNegativeNumber(rec.wrongCount, 1)),
        resolved: Boolean(rec.resolved),
        lastMissedAt: asIsoString(rec.lastMissedAt, now),
        ...(typeof rec.resolvedAt === 'string' ? { resolvedAt: rec.resolvedAt } : {}),
      };
    }
  }

  const examHistory: MockExamAttempt[] = Array.isArray(src.examHistory)
    ? (src.examHistory.filter(
        (item): item is MockExamAttempt =>
          Boolean(item) && typeof item === 'object' && typeof (item as MockExamAttempt).id === 'string',
      ) as MockExamAttempt[]).slice(0, 50)
    : [];

  const aiGeneratedQuestions: ExamQuestion[] = Array.isArray(src.aiGeneratedQuestions)
    ? (src.aiGeneratedQuestions.filter(
        (q): q is ExamQuestion =>
          Boolean(q) &&
          typeof q === 'object' &&
          typeof (q as ExamQuestion).id === 'string' &&
          typeof (q as ExamQuestion).chapterId === 'string' &&
          !EXCLUDED_CHAPTER_IDS.has((q as ExamQuestion).chapterId),
      ) as ExamQuestion[]).slice(0, 80)
    : [];

  const profile: StudentProfile = {
    slug: username,
    displayName,
    createdAt: asIsoString(src.createdAt, base.createdAt),
    lastActiveAt: asIsoString(src.lastActiveAt, now),
    totalAnswered: asNonNegativeNumber(src.totalAnswered, 0),
    totalCorrect: asNonNegativeNumber(src.totalCorrect, 0),
    totalPointsEarned: asNonNegativeNumber(src.totalPointsEarned, 0),
    totalPointsPossible: asNonNegativeNumber(src.totalPointsPossible, 0),
    chapterProgress,
    mistakes,
    examHistory,
    aiGeneratedQuestions,
  };

  sanitizeStudentProfile(profile);
  return profile;
}

const DEFAULT_JSON_FILE_PATH = path.resolve(process.cwd(), 'data', 'users-progress.json');

export function createUserStore(options: UserStoreOptions = {}) {
  const databaseUrl = options.databaseUrl?.trim() || '';
  const usePostgres = databaseUrl.length > 0;
  const jsonFilePath = options.jsonFilePath ?? DEFAULT_JSON_FILE_PATH;

  let pool: PgPool | null = usePostgres
    ? new Pool({
        connectionString: databaseUrl,
        ssl: { rejectUnauthorized: false },
      })
    : null;

  let initialized = false;
  let jsonWriteChain: Promise<void> = Promise.resolve();

  function withJsonLock<T>(task: () => Promise<T>): Promise<T> {
    const result = jsonWriteChain.then(task, task);
    jsonWriteChain = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function ensureJsonFile(): Promise<void> {
    await fs.mkdir(path.dirname(jsonFilePath), { recursive: true });
    try {
      await fs.access(jsonFilePath);
    } catch {
      const initial: JsonUsersFile = { version: 1, users: {} };
      await fs.writeFile(jsonFilePath, JSON.stringify(initial, null, 2), 'utf8');
    }
  }

  async function readJsonFile(): Promise<JsonUsersFile> {
    await ensureJsonFile();
    try {
      const raw = await fs.readFile(jsonFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<JsonUsersFile>;
      if (!parsed || typeof parsed !== 'object' || !parsed.users || typeof parsed.users !== 'object') {
        return { version: 1, users: Object.create(null) as Record<string, UserProgressRecord> };
      }
      const safeUsers = Object.create(null) as Record<string, UserProgressRecord>;
      for (const [k, v] of Object.entries(parsed.users)) {
        if (!FORBIDDEN_KEYS.has(k) && v && typeof v === 'object') {
          safeUsers[k] = v;
        }
      }
      return {
        version: typeof parsed.version === 'number' ? parsed.version : 1,
        users: safeUsers,
      };
    } catch {
      return { version: 1, users: Object.create(null) as Record<string, UserProgressRecord> };
    }
  }

  async function writeJsonAtomic(data: JsonUsersFile): Promise<void> {
    await fs.mkdir(path.dirname(jsonFilePath), { recursive: true });
    const tempPath = `${jsonFilePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tempPath, jsonFilePath);
  }

  async function init(): Promise<void> {
    if (initialized) return;
    if (pool) {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS user_progress (
          username TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          progress JSONB NOT NULL DEFAULT '{}'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    } else {
      await ensureJsonFile();
    }
    initialized = true;
  }

  function hydrateRecord(row: {
    username: string;
    display_name: string;
    progress: unknown;
    updated_at: string | Date;
  }): UserProgressRecord {
    const username = normalizeUsername(row.username);
    const displayName = (row.display_name || row.username).trim();
    const progress = normalizeProgressPayload(username, displayName, row.progress);
    const updatedAt =
      row.updated_at instanceof Date
        ? row.updated_at.toISOString()
        : typeof row.updated_at === 'string'
          ? row.updated_at
          : new Date().toISOString();

    return {
      username,
      display_name: displayName,
      progress,
      updated_at: updatedAt,
    };
  }

  async function loginOrCreate(rawName: unknown): Promise<{
    record: UserProgressRecord;
    isReturning: boolean;
  }> {
    const validation = validateLoginName(rawName);
    if (!validation.valid) {
      throw new Error(validation.error ?? 'Անվավեր անուն։');
    }

    await init();
    const { username, displayName } = validation;

    if (pool) {
      const existingRes = await pool.query<{
        username: string;
        display_name: string;
        progress: unknown;
        updated_at: Date;
      }>(
        'SELECT username, display_name, progress, updated_at FROM user_progress WHERE username = $1',
        [username],
      );

      if (existingRes.rows.length > 0) {
        const record = hydrateRecord(existingRes.rows[0]);
        return { record, isReturning: true };
      }

      const emptyProfile = createEmptyStudentProfile(username, displayName);
      const insertRes = await pool.query<{
        username: string;
        display_name: string;
        progress: unknown;
        updated_at: Date;
      }>(
        `INSERT INTO user_progress (username, display_name, progress, updated_at)
         VALUES ($1, $2, $3::jsonb, NOW())
         ON CONFLICT (username) DO NOTHING
         RETURNING username, display_name, progress, updated_at`,
        [username, displayName, JSON.stringify(emptyProfile)],
      );

      if (insertRes.rows.length > 0) {
        return { record: hydrateRecord(insertRes.rows[0]), isReturning: false };
      }

      // Concurrent creation race: fetch the committed row
      const fallbackRes = await pool.query<{
        username: string;
        display_name: string;
        progress: unknown;
        updated_at: Date;
      }>(
        'SELECT username, display_name, progress, updated_at FROM user_progress WHERE username = $1',
        [username],
      );
      return { record: hydrateRecord(fallbackRes.rows[0]), isReturning: true };
    }

    return withJsonLock(async () => {
      const db = await readJsonFile();
      const existing = Object.prototype.hasOwnProperty.call(db.users, username)
        ? db.users[username]
        : undefined;

      if (existing) {
        const hydrated = hydrateRecord(existing);
        db.users[username] = hydrated;
        return { record: hydrated, isReturning: true };
      }

      const now = new Date().toISOString();
      const created: UserProgressRecord = {
        username,
        display_name: displayName,
        progress: createEmptyStudentProfile(username, displayName),
        updated_at: now,
      };
      db.users[username] = created;
      await writeJsonAtomic(db);
      return { record: created, isReturning: false };
    });
  }

  async function getUser(rawUsername: unknown): Promise<UserProgressRecord | null> {
    const validation = validateLoginName(rawUsername);
    if (!validation.valid) return null;

    await init();
    const { username } = validation;

    if (pool) {
      const res = await pool.query<{
        username: string;
        display_name: string;
        progress: unknown;
        updated_at: Date;
      }>(
        'SELECT username, display_name, progress, updated_at FROM user_progress WHERE username = $1',
        [username],
      );
      if (res.rows.length === 0) return null;
      return hydrateRecord(res.rows[0]);
    }

    const db = await readJsonFile();
    const existing = Object.prototype.hasOwnProperty.call(db.users, username)
      ? db.users[username]
      : undefined;
    if (!existing) return null;
    return hydrateRecord(existing);
  }

  async function saveProgress(
    rawUsername: unknown,
    rawProgress: unknown,
    displayNameOverride?: unknown,
  ): Promise<UserProgressRecord> {
    const validation = validateLoginName(rawUsername);
    if (!validation.valid) {
      throw new Error(validation.error ?? 'Անվավեր օգտատիրոջ անուն։');
    }

    await init();
    const { username } = validation;
    const candidateDisplayName =
      typeof displayNameOverride === 'string' && displayNameOverride.trim().length >= 2
        ? displayNameOverride.trim().slice(0, 60)
        : validation.displayName;

    if (pool) {
      const existingRes = await pool.query<{ display_name: string }>(
        'SELECT display_name FROM user_progress WHERE username = $1',
        [username],
      );
      const effectiveDisplayName =
        existingRes.rows[0]?.display_name?.trim() || candidateDisplayName;
      const normalizedProfile = normalizeProgressPayload(
        username,
        effectiveDisplayName,
        rawProgress,
      );
      normalizedProfile.lastActiveAt = new Date().toISOString();

      const res = await pool.query<{
        username: string;
        display_name: string;
        progress: unknown;
        updated_at: Date;
      }>(
        `INSERT INTO user_progress (username, display_name, progress, updated_at)
         VALUES ($1, $2, $3::jsonb, NOW())
         ON CONFLICT (username)
         DO UPDATE SET
           display_name = COALESCE(NULLIF(user_progress.display_name, ''), EXCLUDED.display_name),
           progress = EXCLUDED.progress,
           updated_at = NOW()
         RETURNING username, display_name, progress, updated_at`,
        [username, effectiveDisplayName, JSON.stringify(normalizedProfile)],
      );

      return hydrateRecord(res.rows[0]);
    }

    return withJsonLock(async () => {
      const db = await readJsonFile();
      const existing = Object.prototype.hasOwnProperty.call(db.users, username)
        ? db.users[username]
        : undefined;
      const effectiveDisplayName = existing?.display_name?.trim() || candidateDisplayName;
      const normalizedProfile = normalizeProgressPayload(
        username,
        effectiveDisplayName,
        rawProgress,
      );
      const now = new Date().toISOString();
      normalizedProfile.lastActiveAt = now;

      const updated: UserProgressRecord = {
        username,
        display_name: effectiveDisplayName,
        progress: normalizedProfile,
        updated_at: now,
      };
      db.users[username] = updated;
      await writeJsonAtomic(db);
      return updated;
    });
  }

  async function mutateProgress<T>(
    rawUsername: unknown,
    mutator: (profile: StudentProfile) => T,
    fallbackDisplayName?: string,
  ): Promise<{ record: UserProgressRecord; result: T }> {
    const validation = validateLoginName(rawUsername);
    if (!validation.valid) {
      throw new Error(validation.error ?? 'Անհրաժեշտ է մուտք գործել հաշիվ։');
    }

    await init();
    const { username } = validation;
    const defaultDisplayName = fallbackDisplayName?.trim() || validation.displayName;

    if (pool) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const existingRes = await client.query<{
          username: string;
          display_name: string;
          progress: unknown;
          updated_at: Date;
        }>(
          'SELECT username, display_name, progress, updated_at FROM user_progress WHERE username = $1 FOR UPDATE',
          [username],
        );

        let displayName = defaultDisplayName;
        let profile: StudentProfile;
        if (existingRes.rows.length > 0) {
          const hydrated = hydrateRecord(existingRes.rows[0]);
          displayName = hydrated.display_name;
          profile = hydrated.progress;
        } else {
          profile = createEmptyStudentProfile(username, displayName);
        }

        const result = mutator(profile);
        sanitizeStudentProfile(profile);
        profile.lastActiveAt = new Date().toISOString();

        const savedRes = await client.query<{
          username: string;
          display_name: string;
          progress: unknown;
          updated_at: Date;
        }>(
          `INSERT INTO user_progress (username, display_name, progress, updated_at)
           VALUES ($1, $2, $3::jsonb, NOW())
           ON CONFLICT (username)
           DO UPDATE SET
             progress = EXCLUDED.progress,
             updated_at = NOW()
           RETURNING username, display_name, progress, updated_at`,
          [username, displayName, JSON.stringify(profile)],
        );

        await client.query('COMMIT');
        return { record: hydrateRecord(savedRes.rows[0]), result };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    return withJsonLock(async () => {
      const db = await readJsonFile();
      const existing = Object.prototype.hasOwnProperty.call(db.users, username)
        ? db.users[username]
        : undefined;

      const displayName = existing?.display_name?.trim() || defaultDisplayName;
      const profile = existing
        ? normalizeProgressPayload(username, displayName, existing.progress)
        : createEmptyStudentProfile(username, displayName);

      const result = mutator(profile);
      sanitizeStudentProfile(profile);
      const now = new Date().toISOString();
      profile.lastActiveAt = now;

      const updated: UserProgressRecord = {
        username,
        display_name: displayName,
        progress: profile,
        updated_at: now,
      };
      db.users[username] = updated;
      await writeJsonAtomic(db);
      return { record: updated, result };
    });
  }

  async function close(): Promise<void> {
    if (pool) {
      await pool.end();
      pool = null;
    }
  }

  return {
    mode: usePostgres ? ('postgres' as const) : ('json' as const),
    init,
    loginOrCreate,
    getUser,
    saveProgress,
    mutateProgress,
    close,
  };
}

export const userStore = createUserStore({
  databaseUrl: process.env.DATABASE_URL,
});

export async function initUserStore(): Promise<void> {
  await userStore.init();
}

export async function loginOrCreateUser(rawName: unknown) {
  return userStore.loginOrCreate(rawName);
}

export async function getUserRecord(rawUsername: unknown) {
  return userStore.getUser(rawUsername);
}

export async function saveUserProgress(
  rawUsername: unknown,
  rawProgress: unknown,
  displayNameOverride?: unknown,
) {
  return userStore.saveProgress(rawUsername, rawProgress, displayNameOverride);
}

export async function recordUserPracticeAnswer(params: {
  username: string;
  question: ExamQuestion;
  answer: UserAnswerValue;
}): Promise<{
  profile: StudentProfile;
  earnedPoints: number;
  maxPoints: number;
  isFullyCorrect: boolean;
}> {
  const { record, result } = await userStore.mutateProgress(params.username, (profile) => {
    const grade = gradeQuestion(params.question, params.answer);
    const now = new Date().toISOString();

    profile.lastActiveAt = now;
    profile.totalAnswered += 1;
    if (grade.isFullyCorrect) {
      profile.totalCorrect += 1;
    }
    profile.totalPointsEarned += grade.earnedPoints;
    profile.totalPointsPossible += grade.maxPoints;

    const chId = params.question.chapterId;
    const chProg = profile.chapterProgress[chId] ?? {
      chapterId: chId,
      answeredIds: [],
      correctIds: [],
      attempts: 0,
      lastPracticedAt: now,
    };
    chProg.attempts += 1;
    chProg.lastPracticedAt = now;
    if (!chProg.answeredIds.includes(params.question.id)) {
      chProg.answeredIds.push(params.question.id);
    }
    if (grade.isFullyCorrect && !chProg.correctIds.includes(params.question.id)) {
      chProg.correctIds.push(params.question.id);
    }
    profile.chapterProgress[chId] = chProg;

    const existingMistake = profile.mistakes[params.question.id];
    if (!grade.isFullyCorrect) {
      profile.mistakes[params.question.id] = {
        questionId: params.question.id,
        questionSnapshot: params.question,
        lastWrongAnswer: params.answer,
        wrongCount: (existingMistake?.wrongCount ?? 0) + 1,
        resolved: false,
        lastMissedAt: now,
      };
    } else if (existingMistake && !existingMistake.resolved) {
      existingMistake.resolved = true;
      existingMistake.resolvedAt = now;
      profile.mistakes[params.question.id] = existingMistake;
    }

    return grade;
  });

  return {
    profile: record.progress,
    earnedPoints: result.earnedPoints,
    maxPoints: result.maxPoints,
    isFullyCorrect: result.isFullyCorrect,
  };
}

export async function recordUserMockExamAttempt(params: {
  username: string;
  attempt: MockExamAttempt;
  questions: ExamQuestion[];
  answers: Record<string, UserAnswerValue>;
}): Promise<StudentProfile> {
  const { record } = await userStore.mutateProgress(params.username, (profile) => {
    const now = new Date().toISOString();
    profile.lastActiveAt = now;
    profile.examHistory = [params.attempt, ...profile.examHistory].slice(0, 50);

    for (const q of params.questions) {
      const userAns = params.answers[q.id];
      const grade = gradeQuestion(q, userAns);

      profile.totalAnswered += 1;
      if (grade.isFullyCorrect) {
        profile.totalCorrect += 1;
      }
      profile.totalPointsEarned += grade.earnedPoints;
      profile.totalPointsPossible += grade.maxPoints;

      const chProg = profile.chapterProgress[q.chapterId] ?? {
        chapterId: q.chapterId,
        answeredIds: [],
        correctIds: [],
        attempts: 0,
        lastPracticedAt: now,
      };
      chProg.attempts += 1;
      chProg.lastPracticedAt = now;
      if (!chProg.answeredIds.includes(q.id)) {
        chProg.answeredIds.push(q.id);
      }
      if (grade.isFullyCorrect && !chProg.correctIds.includes(q.id)) {
        chProg.correctIds.push(q.id);
      }
      profile.chapterProgress[q.chapterId] = chProg;

      if (!grade.isFullyCorrect) {
        const prev = profile.mistakes[q.id];
        const fallbackWrongAnswer: UserAnswerValue =
          userAns ??
          (q.type === 'mcq'
            ? { type: 'mcq', selected: q.correctOption === 'ա' ? 'բ' : 'ա' }
            : { type: 'matching', pairs: {} });
        profile.mistakes[q.id] = {
          questionId: q.id,
          questionSnapshot: q,
          lastWrongAnswer: fallbackWrongAnswer,
          wrongCount: (prev?.wrongCount ?? 0) + 1,
          resolved: false,
          lastMissedAt: now,
        };
      }
    }
  });

  return record.progress;
}

export async function resolveUserMistake(
  username: string,
  questionId: string,
): Promise<StudentProfile> {
  const { record } = await userStore.mutateProgress(username, (profile) => {
    const mistake = profile.mistakes[questionId];
    if (mistake) {
      const now = new Date().toISOString();
      mistake.resolved = true;
      mistake.resolvedAt = now;
      profile.lastActiveAt = now;
    }
  });
  return record.progress;
}

export async function saveAiQuestionToUser(
  username: string,
  question: ExamQuestion,
): Promise<StudentProfile> {
  const { record } = await userStore.mutateProgress(username, (profile) => {
    profile.aiGeneratedQuestions = [question, ...profile.aiGeneratedQuestions].slice(0, 80);
    profile.lastActiveAt = new Date().toISOString();
  });
  return record.progress;
}
