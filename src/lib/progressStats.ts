import type {
  ChapterMeta,
  ExamQuestion,
  MistakeRecord,
  StudentProfile,
  TextbookId,
} from '../types/curriculum';

export interface WeakTopicStat {
  chapterId: string;
  chapterTitle: string;
  textbookId: TextbookId;
  activeMistakes: number;
  totalWrongAttempts: number;
  accuracyPercent: number;
}

export interface TextbookProgressStat {
  textbookId: TextbookId;
  completedChapters: number;
  totalChapters: number;
  answeredQuestions: number;
  totalQuestions: number;
  accuracyPercent: number;
}

export function normalizeStudentSlug(rawName: string): string {
  const trimmed = rawName.trim().toLowerCase();
  const cleaned = trimmed
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\u0531-\u058F\u0561-\u0587-]/gi, '');
  return cleaned.slice(0, 64);
}

export function validateStudentName(rawName: string): { valid: boolean; error?: string; trimmed: string } {
  const trimmed = rawName.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) {
    return { valid: false, error: 'Խնդրում ենք մուտքագրել առնվազն 2 նիշից բաղկացած անուն։', trimmed };
  }
  if (trimmed.length > 50) {
    return { valid: false, error: 'Անունը չի կարող գերազանցել 50 նիշը։', trimmed };
  }
  const slug = normalizeStudentSlug(trimmed);
  if (slug.length < 2) {
    return { valid: false, error: 'Օգտագործեք հայերեն կամ լատինատառ տառեր։', trimmed };
  }
  return { valid: true, trimmed };
}

export function computeAverageScore(profile: StudentProfile): number {
  if (profile.examHistory.length > 0) {
    const sum = profile.examHistory.reduce((acc, item) => acc + item.percentage, 0);
    return Math.round(sum / profile.examHistory.length);
  }
  if (profile.totalPointsPossible > 0) {
    return Math.round((profile.totalPointsEarned / profile.totalPointsPossible) * 100);
  }
  return 0;
}

export function getActiveMistakes(profile: StudentProfile): MistakeRecord[] {
  return Object.values(profile.mistakes)
    .filter((m) => !m.resolved)
    .sort((a, b) => b.wrongCount - a.wrongCount || b.lastMissedAt.localeCompare(a.lastMissedAt));
}

export function computeWeakTopics(
  profile: StudentProfile,
  chapters: ChapterMeta[],
): WeakTopicStat[] {
  const byChapter = new Map<
    string,
    { activeMistakes: number; totalWrongAttempts: number }
  >();

  for (const m of Object.values(profile.mistakes)) {
    const chId = m.questionSnapshot.chapterId;
    const prev = byChapter.get(chId) ?? { activeMistakes: 0, totalWrongAttempts: 0 };
    if (!m.resolved) {
      prev.activeMistakes += 1;
    }
    prev.totalWrongAttempts += m.wrongCount;
    byChapter.set(chId, prev);
  }

  const results: WeakTopicStat[] = [];
  for (const ch of chapters) {
    const mistakeInfo = byChapter.get(ch.id);
    const prog = profile.chapterProgress[ch.id];
    const answered = prog?.answeredIds.length ?? 0;
    const correct = prog?.correctIds.length ?? 0;
    const accuracyPercent = answered > 0 ? Math.round((correct / answered) * 100) : 100;

    if ((mistakeInfo && mistakeInfo.activeMistakes > 0) || (answered > 0 && accuracyPercent < 75)) {
      results.push({
        chapterId: ch.id,
        chapterTitle: `${ch.number}. ${ch.title}`,
        textbookId: ch.textbookId,
        activeMistakes: mistakeInfo?.activeMistakes ?? 0,
        totalWrongAttempts: mistakeInfo?.totalWrongAttempts ?? 0,
        accuracyPercent,
      });
    }
  }

  return results.sort(
    (a, b) =>
      b.activeMistakes - a.activeMistakes ||
      b.totalWrongAttempts - a.totalWrongAttempts ||
      a.accuracyPercent - b.accuracyPercent,
  );
}

export function computeTextbookProgress(
  profile: StudentProfile,
  chapters: ChapterMeta[],
  questions: ExamQuestion[],
): Record<TextbookId, TextbookProgressStat> {
  const ids: TextbookId[] = ['grade9', 'grade10', 'grade11'];
  const out = {} as Record<TextbookId, TextbookProgressStat>;

  for (const tbId of ids) {
    const tbChapters = chapters.filter((c) => c.textbookId === tbId);
    const tbQuestions = questions.filter((q) => q.textbookId === tbId);
    let completedChapters = 0;
    let answeredQuestions = 0;
    let correctQuestions = 0;

    for (const ch of tbChapters) {
      const chQuestions = tbQuestions.filter((q) => q.chapterId === ch.id);
      const prog = profile.chapterProgress[ch.id];
      const ans = prog?.answeredIds.length ?? 0;
      const cor = prog?.correctIds.length ?? 0;
      answeredQuestions += ans;
      correctQuestions += cor;
      if (
        chQuestions.length > 0 &&
        ans >= chQuestions.length &&
        cor >= Math.ceil(chQuestions.length * 0.6)
      ) {
        completedChapters += 1;
      }
    }

    out[tbId] = {
      textbookId: tbId,
      completedChapters,
      totalChapters: tbChapters.length,
      answeredQuestions,
      totalQuestions: tbQuestions.length,
      accuracyPercent:
        answeredQuestions > 0 ? Math.round((correctQuestions / answeredQuestions) * 100) : 0,
    };
  }

  return out;
}
