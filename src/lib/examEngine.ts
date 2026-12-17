import type {
  ExamQuestion,
  MatchingQuestion,
  McqQuestion,
  MockExamAttempt,
  UserAnswerValue,
} from '../types/curriculum';

export interface QuestionGradeResult {
  questionId: string;
  section: 1 | 2 | 3;
  earnedPoints: number;
  maxPoints: number;
  isFullyCorrect: boolean;
  isAnswered: boolean;
}

export function gradeQuestion(
  question: ExamQuestion,
  answer: UserAnswerValue | undefined,
): QuestionGradeResult {
  if (!answer) {
    return {
      questionId: question.id,
      section: question.section,
      earnedPoints: 0,
      maxPoints: question.points,
      isFullyCorrect: false,
      isAnswered: false,
    };
  }

  if (question.type === 'mcq' && answer.type === 'mcq') {
    const isCorrect = answer.selected === question.correctOption;
    return {
      questionId: question.id,
      section: question.section,
      earnedPoints: isCorrect ? question.points : 0,
      maxPoints: question.points,
      isFullyCorrect: isCorrect,
      isAnswered: true,
    };
  }

  if (question.type === 'matching' && answer.type === 'matching') {
    const keys: Array<'1' | '2' | '3' | '4'> = ['1', '2', '3', '4'];
    let earned = 0;
    let answeredCount = 0;
    for (const k of keys) {
      const picked = answer.pairs[k];
      if (picked) {
        answeredCount += 1;
        if (picked === question.correctPairs[k]) {
          earned += 1;
        }
      }
    }
    return {
      questionId: question.id,
      section: 3,
      earnedPoints: earned,
      maxPoints: 4,
      isFullyCorrect: earned === 4,
      isAnswered: answeredCount > 0,
    };
  }

  return {
    questionId: question.id,
    section: question.section,
    earnedPoints: 0,
    maxPoints: question.points,
    isFullyCorrect: false,
    isAnswered: false,
  };
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed >>> 0;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export interface MockExamSpec {
  mode: 'full' | 'express';
  durationSeconds: number;
  questions: ExamQuestion[];
  maxPoints: number;
}

function selectBalancedByChapter<T extends ExamQuestion>(
  items: T[],
  count: number,
  seed: number,
): T[] {
  if (items.length <= count) {
    return deterministicShuffle(items, seed);
  }

  const byChapter = new Map<string, T[]>();
  for (const item of items) {
    const bucket = byChapter.get(item.chapterId);
    if (bucket) {
      bucket.push(item);
    } else {
      byChapter.set(item.chapterId, [item]);
    }
  }

  const chapterKeys = deterministicShuffle(Array.from(byChapter.keys()), seed + 3);
  const queues = chapterKeys.map((key, idx) =>
    deterministicShuffle(byChapter.get(key)!, seed + 17 * (idx + 1)),
  );

  const picked: T[] = [];
  let round = 0;
  while (picked.length < count) {
    let addedInRound = false;
    for (const qList of queues) {
      if (round < qList.length) {
        picked.push(qList[round]);
        addedInRound = true;
        if (picked.length === count) break;
      }
    }
    if (!addedInRound) break;
    round += 1;
  }

  return deterministicShuffle(picked, seed + 53);
}

/**
 * Generates an official UFAR-proportioned mock exam:
 * - Full mode: 60 Section 1 (1pt) + 10 Section 2 (2pt) + 5 Section 3 (4pt) = 75 questions / 100 points / 150 min (2.5 hours)
 * - Express mode: 16 Section 1 (1pt) + 6 Section 2 (2pt) + 3 Section 3 (4pt) = 25 questions / 40 points / 45 min
 */
export function buildMockExam(
  pool: ExamQuestion[],
  mode: 'full' | 'express',
  seed: number = Date.now(),
): MockExamSpec {
  const counts =
    mode === 'full'
      ? { s1: 60, s2: 10, s3: 5, durationSeconds: 150 * 60 }
      : { s1: 16, s2: 6, s3: 3, durationSeconds: 45 * 60 };

  const sec1 = selectBalancedByChapter(
    pool.filter((q): q is McqQuestion => q.type === 'mcq' && q.section === 1),
    counts.s1,
    seed + 11,
  );
  const sec2 = selectBalancedByChapter(
    pool.filter((q): q is McqQuestion => q.type === 'mcq' && q.section === 2),
    counts.s2,
    seed + 23,
  );
  const sec3 = selectBalancedByChapter(
    pool.filter((q): q is MatchingQuestion => q.type === 'matching' && q.section === 3),
    counts.s3,
    seed + 37,
  );

  const selected: ExamQuestion[] = [...sec1, ...sec2, ...sec3];

  const maxPoints = selected.reduce((sum, q) => sum + q.points, 0);

  return {
    mode,
    durationSeconds: counts.durationSeconds,
    questions: selected,
    maxPoints,
  };
}

export function evaluateMockExam(params: {
  id: string;
  mode: 'full' | 'express';
  questions: ExamQuestion[];
  answers: Record<string, UserAnswerValue>;
  startedAt: string;
  completedAt: string;
  durationSeconds: number;
}): {
  attempt: MockExamAttempt;
  grades: QuestionGradeResult[];
} {
  const section1 = { earned: 0, max: 0, correct: 0, total: 0 };
  const section2 = { earned: 0, max: 0, correct: 0, total: 0 };
  const section3 = { earned: 0, max: 0, correct: 0, total: 0 };
  const missedQuestionIds: string[] = [];
  const grades: QuestionGradeResult[] = [];

  for (const q of params.questions) {
    const g = gradeQuestion(q, params.answers[q.id]);
    grades.push(g);

    const bucket = q.section === 1 ? section1 : q.section === 2 ? section2 : section3;
    bucket.earned += g.earnedPoints;
    bucket.max += g.maxPoints;
    bucket.total += 1;
    if (g.isFullyCorrect) {
      bucket.correct += 1;
    } else {
      missedQuestionIds.push(q.id);
    }
  }

  const totalPoints = section1.earned + section2.earned + section3.earned;
  const maxPoints = section1.max + section2.max + section3.max;
  const percentage = maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 100) : 0;

  return {
    attempt: {
      id: params.id,
      mode: params.mode,
      startedAt: params.startedAt,
      completedAt: params.completedAt,
      durationSeconds: params.durationSeconds,
      totalPoints,
      maxPoints,
      percentage,
      sectionBreakdown: { section1, section2, section3 },
      missedQuestionIds,
    },
    grades,
  };
}

export function formatExamTimer(secondsRemaining: number): string {
  const safe = Math.max(0, Math.floor(secondsRemaining));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
