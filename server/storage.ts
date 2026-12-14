import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ExamQuestion,
  MockExamAttempt,
  StudentProfile,
  UserAnswerValue,
} from '../src/types/curriculum.ts';
import { EXCLUDED_CHAPTER_IDS } from '../src/data/curriculum.ts';
import { gradeQuestion } from '../src/lib/examEngine.ts';
import { normalizeStudentSlug, validateStudentName } from '../src/lib/progressStats.ts';

interface StudentsDatabase {
  version: number;
  students: Record<string, StudentProfile>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'students.json');

let writeChain: Promise<void> = Promise.resolve();

async function ensureDbFile(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DB_PATH);
  } catch {
    const initial: StudentsDatabase = { version: 1, students: {} };
    await fs.writeFile(DB_PATH, JSON.stringify(initial, null, 2), 'utf8');
  }
}

async function readDb(): Promise<StudentsDatabase> {
  await ensureDbFile();
  try {
    const raw = await fs.readFile(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StudentsDatabase>;
    if (!parsed || typeof parsed !== 'object' || !parsed.students || typeof parsed.students !== 'object') {
      return { version: 1, students: {} };
    }
    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      students: parsed.students,
    };
  } catch {
    return { version: 1, students: {} };
  }
}

async function writeDbAtomic(db: StudentsDatabase): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tempPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(db, null, 2), 'utf8');
  await fs.rename(tempPath, DB_PATH);
}

function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
  const result = writeChain.then(task, task);
  writeChain = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function createEmptyProfile(slug: string, displayName: string): StudentProfile {
  const now = new Date().toISOString();
  return {
    slug,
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

function sanitizeStudentProfile(profile: StudentProfile): boolean {
  let changed = false;

  for (const chId of Object.keys(profile.chapterProgress)) {
    if (EXCLUDED_CHAPTER_IDS.has(chId)) {
      delete profile.chapterProgress[chId];
      changed = true;
    }
  }

  for (const [qId, record] of Object.entries(profile.mistakes)) {
    if (EXCLUDED_CHAPTER_IDS.has(record.questionSnapshot.chapterId)) {
      delete profile.mistakes[qId];
      changed = true;
    }
  }

  const filteredAi = profile.aiGeneratedQuestions.filter(
    (q) => !EXCLUDED_CHAPTER_IDS.has(q.chapterId),
  );
  if (filteredAi.length !== profile.aiGeneratedQuestions.length) {
    profile.aiGeneratedQuestions = filteredAi;
    changed = true;
  }

  return changed;
}

export const DEFAULT_STUDENT_SLUG = 'default';
export const DEFAULT_STUDENT_NAME = 'Դիմորդ';

export async function getOrCreateDefaultStudent(): Promise<StudentProfile> {
  return withWriteLock(async () => {
    const db = await readDb();
    const existing = db.students[DEFAULT_STUDENT_SLUG];
    const now = new Date().toISOString();
    if (existing) {
      sanitizeStudentProfile(existing);
      existing.lastActiveAt = now;
      await writeDbAtomic(db);
      return existing;
    }
    const created = createEmptyProfile(DEFAULT_STUDENT_SLUG, DEFAULT_STUDENT_NAME);
    db.students[DEFAULT_STUDENT_SLUG] = created;
    await writeDbAtomic(db);
    return created;
  });
}

export async function loginOrCreateStudent(rawName: string): Promise<{
  profile: StudentProfile;
  isReturning: boolean;
}> {
  const validation = validateStudentName(rawName);
  if (!validation.valid) {
    throw new Error(validation.error ?? 'Անվավեր անուն։');
  }

  const slug = normalizeStudentSlug(validation.trimmed);
  return withWriteLock(async () => {
    const db = await readDb();
    const existing = db.students[slug];
    const now = new Date().toISOString();

    if (existing) {
      sanitizeStudentProfile(existing);
      existing.displayName = validation.trimmed;
      existing.lastActiveAt = now;
      await writeDbAtomic(db);
      return { profile: existing, isReturning: true };
    }

    const created = createEmptyProfile(slug, validation.trimmed);
    db.students[slug] = created;
    await writeDbAtomic(db);
    return { profile: created, isReturning: false };
  });
}

export async function getStudentBySlug(slug: string): Promise<StudentProfile | null> {
  const cleanSlug = normalizeStudentSlug(slug);
  if (!cleanSlug) return null;
  const db = await readDb();
  const profile = db.students[cleanSlug];
  if (!profile) return null;
  if (sanitizeStudentProfile(profile)) {
    await withWriteLock(async () => {
      const latestDb = await readDb();
      if (latestDb.students[cleanSlug]) {
        sanitizeStudentProfile(latestDb.students[cleanSlug]);
        await writeDbAtomic(latestDb);
      }
    });
  }
  return profile;
}

export async function recordPracticeAnswer(params: {
  slug?: string;
  question: ExamQuestion;
  answer: UserAnswerValue;
  fromMistakesReview?: boolean;
}): Promise<{
  profile: StudentProfile;
  earnedPoints: number;
  maxPoints: number;
  isFullyCorrect: boolean;
}> {
  const cleanSlug = normalizeStudentSlug(params.slug || DEFAULT_STUDENT_SLUG) || DEFAULT_STUDENT_SLUG;
  return withWriteLock(async () => {
    const db = await readDb();
    let profile = db.students[cleanSlug];
    if (!profile) {
      profile = createEmptyProfile(cleanSlug, DEFAULT_STUDENT_NAME);
      db.students[cleanSlug] = profile;
    }

    const grade = gradeQuestion(params.question, params.answer);
    const now = new Date().toISOString();

    profile.lastActiveAt = now;
    profile.totalAnswered += 1;
    if (grade.isFullyCorrect) {
      profile.totalCorrect += 1;
    }
    profile.totalPointsEarned += grade.earnedPoints;
    profile.totalPointsPossible += grade.maxPoints;

    // Update chapter progress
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

    // Update mistakes bank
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

    await writeDbAtomic(db);
    return {
      profile,
      earnedPoints: grade.earnedPoints,
      maxPoints: grade.maxPoints,
      isFullyCorrect: grade.isFullyCorrect,
    };
  });
}

export async function recordMockExamAttempt(params: {
  slug?: string;
  attempt: MockExamAttempt;
  questions: ExamQuestion[];
  answers: Record<string, UserAnswerValue>;
}): Promise<StudentProfile> {
  const cleanSlug =
    normalizeStudentSlug(params.slug || DEFAULT_STUDENT_SLUG) || DEFAULT_STUDENT_SLUG;
  return withWriteLock(async () => {
    const db = await readDb();
    let profile = db.students[cleanSlug];
    if (!profile) {
      profile = createEmptyProfile(cleanSlug, DEFAULT_STUDENT_NAME);
      db.students[cleanSlug] = profile;
    }

    const now = new Date().toISOString();
    profile.lastActiveAt = now;
    profile.examHistory = [params.attempt, ...profile.examHistory].slice(0, 30);

    for (const q of params.questions) {
      const userAns = params.answers[q.id];
      const grade = gradeQuestion(q, userAns);

      profile.totalAnswered += 1;
      if (grade.isFullyCorrect) {
        profile.totalCorrect += 1;
      }
      profile.totalPointsEarned += grade.earnedPoints;
      profile.totalPointsPossible += grade.maxPoints;

      // Update chapter progress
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

      // Collect missed questions into mistakes bank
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

    await writeDbAtomic(db);
    return profile;
  });
}

export async function resolveStudentMistake(
  slug: string,
  questionId: string,
): Promise<StudentProfile> {
  const cleanSlug = normalizeStudentSlug(slug || DEFAULT_STUDENT_SLUG) || DEFAULT_STUDENT_SLUG;
  return withWriteLock(async () => {
    const db = await readDb();
    let profile = db.students[cleanSlug];
    if (!profile) {
      profile = createEmptyProfile(cleanSlug, DEFAULT_STUDENT_NAME);
      db.students[cleanSlug] = profile;
    }

    const record = profile.mistakes[questionId];
    if (record) {
      record.resolved = true;
      record.resolvedAt = new Date().toISOString();
      profile.lastActiveAt = new Date().toISOString();
      await writeDbAtomic(db);
    }
    return profile;
  });
}

export async function saveAiQuestionToStudent(
  slug: string,
  question: ExamQuestion,
): Promise<StudentProfile> {
  const cleanSlug = normalizeStudentSlug(slug || DEFAULT_STUDENT_SLUG) || DEFAULT_STUDENT_SLUG;
  return withWriteLock(async () => {
    const db = await readDb();
    let profile = db.students[cleanSlug];
    if (!profile) {
      profile = createEmptyProfile(cleanSlug, DEFAULT_STUDENT_NAME);
      db.students[cleanSlug] = profile;
    }

    profile.aiGeneratedQuestions = [question, ...profile.aiGeneratedQuestions].slice(0, 80);
    profile.lastActiveAt = new Date().toISOString();
    await writeDbAtomic(db);
    return profile;
  });
}
