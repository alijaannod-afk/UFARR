import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, EXCLUDED_CHAPTER_IDS, LESSON_NOTES, TEXTBOOKS } from '../data/curriculum';
import { STATIC_QUESTIONS } from '../data/questions';
import {
  buildMockExam,
  evaluateMockExam,
  formatExamTimer,
  gradeQuestion,
} from './examEngine';
import {
  computeAverageScore,
  computeWeakTopics,
  normalizeStudentSlug,
  validateStudentName,
} from './progressStats';
import type { MatchingQuestion, McqQuestion, StudentProfile } from '../types/curriculum';

test('UFAR question bank has enough authentic questions for a full 100-point exam without repeats', () => {
  const fullExam = buildMockExam(STATIC_QUESTIONS, 'full', 42);
  assert.equal(fullExam.questions.length, 75);
  assert.equal(fullExam.maxPoints, 100);
  assert.equal(fullExam.durationSeconds, 150 * 60);

  const uniqueIds = new Set(fullExam.questions.map((q) => q.id));
  assert.equal(uniqueIds.size, 75);

  const sec1 = fullExam.questions.filter((q) => q.section === 1);
  const sec2 = fullExam.questions.filter((q) => q.section === 2);
  const sec3 = fullExam.questions.filter((q) => q.section === 3);
  assert.equal(sec1.length, 60);
  assert.equal(sec2.length, 10);
  assert.equal(sec3.length, 5);
});

test('Express mock exam assembles 25 questions worth 40 points in 45 minutes', () => {
  const expressExam = buildMockExam(STATIC_QUESTIONS, 'express', 7);
  assert.equal(expressExam.questions.length, 25);
  assert.equal(expressExam.maxPoints, 40);
  assert.equal(expressExam.durationSeconds, 45 * 60);
});

test('Every static question and lesson keyTerm is strictly grounded within valid textbook & chapter pages', () => {
  const chapterById = new Map(CHAPTERS.map((c) => [c.id, c]));
  const lessonById = new Map(LESSON_NOTES.map((l) => [l.id, l]));
  const seenIds = new Set<string>();
  const seenPrompts = new Set<string>();

  assert.ok(STATIC_QUESTIONS.length >= 140, `Expected expanded question bank >=140, got ${STATIC_QUESTIONS.length}`);

  for (const q of STATIC_QUESTIONS) {
    assert.ok(!seenIds.has(q.id), `Duplicate question id: ${q.id}`);
    seenIds.add(q.id);

    const normPrompt = q.prompt.trim().toLowerCase();
    assert.ok(!seenPrompts.has(normPrompt), `Duplicate question prompt on ${q.id}`);
    seenPrompts.add(normPrompt);

    const book = TEXTBOOKS[q.textbookId];
    assert.ok(book, `Invalid textbookId on ${q.id}`);

    const chapter = chapterById.get(q.chapterId);
    assert.ok(chapter, `Invalid chapterId on ${q.id}`);
    assert.equal(chapter.textbookId, q.textbookId, `Mismatched textbookId/chapterId on ${q.id}`);

    const lesson = lessonById.get(q.lessonId);
    assert.ok(lesson, `Invalid lessonId on ${q.id}`);
    assert.equal(lesson.chapterId, q.chapterId, `Mismatched lessonId/chapterId on ${q.id}`);

    assert.ok(
      q.pageNumber >= 1 && q.pageNumber <= book.totalPages,
      `Out-of-bounds pageNumber ${q.pageNumber} on ${q.id}`,
    );
    assert.ok(
      q.pageNumber >= chapter.pageStart && q.pageNumber <= chapter.pageEnd,
      `Question ${q.id} page ${q.pageNumber} outside chapter ${chapter.id} [${chapter.pageStart}, ${chapter.pageEnd}]`,
    );

    if (q.type === 'mcq') {
      const keys = q.options.map((o) => o.key);
      assert.deepEqual(keys, ['ա', 'բ', 'գ', 'դ'], `MCQ ${q.id} options keys invalid`);
      assert.ok(keys.includes(q.correctOption), `MCQ ${q.id} correctOption invalid`);
    } else {
      assert.equal(q.leftItems.length, 4, `Matching ${q.id} must have 4 left items`);
      assert.equal(q.rightItems.length, 4, `Matching ${q.id} must have 4 right items`);
      const assigned = Object.values(q.correctPairs);
      assert.equal(new Set(assigned).size, 4, `Matching ${q.id} must be a 1-to-1 bijection`);
      for (const k of ['1', '2', '3', '4'] as const) {
        assert.ok(['ա', 'բ', 'գ', 'դ'].includes(q.correctPairs[k]), `Matching ${q.id} pair ${k} invalid`);
      }
    }
  }

  for (const lesson of LESSON_NOTES) {
    const chapter = chapterById.get(lesson.chapterId)!;
    for (const kt of lesson.keyTerms) {
      assert.ok(
        kt.page >= chapter.pageStart && kt.page <= chapter.pageEnd,
        `KeyTerm "${kt.term}" page ${kt.page} outside chapter ${chapter.id} [${chapter.pageStart}, ${chapter.pageEnd}]`,
      );
    }
  }
});

test('UFAR curriculum strictly excludes Grade 10 Themes 3-4 & Grade 11 Theme 2 and forbids technical/textbook-author trivia', () => {
  assert.equal(CHAPTERS.length, 13);
  assert.equal(CHAPTERS.filter((c) => c.textbookId === 'grade9').length, 6);
  assert.equal(CHAPTERS.filter((c) => c.textbookId === 'grade10').length, 2);
  assert.equal(CHAPTERS.filter((c) => c.textbookId === 'grade11').length, 5);

  for (const ch of CHAPTERS) {
    assert.ok(!EXCLUDED_CHAPTER_IDS.has(ch.id), `Excluded chapter leaked into CHAPTERS: ${ch.id}`);
  }
  for (const note of LESSON_NOTES) {
    assert.ok(
      !EXCLUDED_CHAPTER_IDS.has(note.chapterId),
      `Excluded chapter leaked into LESSON_NOTES: ${note.id} (${note.chapterId})`,
    );
  }

  const forbiddenPatterns = [
    /դասագրք(?:ի|ում|ը)\s+հեղինակ/i,
    /գրք(?:ի|ում|ը)\s+հեղինակ/i,
    /հրատարակչություն/i,
    /խմբագիր/i,
    /\bISBN\b/i,
    /\bQR\b/i,
    /Զանգակ/i,
    /Գյուլբուդաղյան/i,
    /Գալստյան/i,
    /Մանուչարյան/i,
    /Բարսեղյան/i,
    /Թովմասյան/i,
  ];

  for (const q of STATIC_QUESTIONS) {
    assert.ok(
      !EXCLUDED_CHAPTER_IDS.has(q.chapterId),
      `Excluded chapter leaked into STATIC_QUESTIONS: ${q.id} (${q.chapterId})`,
    );

    const searchableText =
      q.type === 'mcq'
        ? [q.prompt, ...q.options.map((o) => o.text)].join(' ')
        : [q.prompt, ...q.leftItems.map((i) => i.text), ...q.rightItems.map((i) => i.text)].join(' ');

    for (const pattern of forbiddenPatterns) {
      assert.ok(
        !pattern.test(searchableText),
        `Technical/textbook-author pattern ${pattern} matched on ${q.id}: ${q.prompt}`,
      );
    }
  }
});

test('gradeQuestion scores 1pt MCQ, 2pt MCQ, and partial 4pt matching accurately', () => {
  const q1 = STATIC_QUESTIONS.find((q): q is McqQuestion => q.section === 1)!;
  assert.equal(gradeQuestion(q1, { type: 'mcq', selected: q1.correctOption }).earnedPoints, 1);
  assert.equal(gradeQuestion(q1, undefined).earnedPoints, 0);

  const q2 = STATIC_QUESTIONS.find((q): q is McqQuestion => q.section === 2)!;
  assert.equal(gradeQuestion(q2, { type: 'mcq', selected: q2.correctOption }).earnedPoints, 2);

  const q3 = STATIC_QUESTIONS.find((q): q is MatchingQuestion => q.section === 3)!;
  const partialRes = gradeQuestion(q3, {
    type: 'matching',
    pairs: {
      '1': q3.correctPairs['1'],
      '2': q3.correctPairs['2'],
      '3': q3.correctPairs['3'] === 'ա' ? 'բ' : 'ա',
      '4': q3.correctPairs['4'] === 'ա' ? 'բ' : 'ա',
    },
  });
  assert.equal(partialRes.earnedPoints, 2);
  assert.equal(partialRes.maxPoints, 4);
  assert.equal(partialRes.isFullyCorrect, false);

  const fullRes = gradeQuestion(q3, {
    type: 'matching',
    pairs: { ...q3.correctPairs },
  });
  assert.equal(fullRes.earnedPoints, 4);
  assert.equal(fullRes.isFullyCorrect, true);
});

test('evaluateMockExam computes exact 100-point breakdown and missed list', () => {
  const exam = buildMockExam(STATIC_QUESTIONS, 'express', 99);
  const answers: Record<string, any> = {};
  for (const q of exam.questions) {
    if (q.type === 'mcq') {
      answers[q.id] = { type: 'mcq', selected: q.correctOption };
    } else {
      answers[q.id] = { type: 'matching', pairs: { ...q.correctPairs } };
    }
  }
  const firstQ = exam.questions[0] as McqQuestion;
  answers[firstQ.id] = {
    type: 'mcq',
    selected: firstQ.correctOption === 'ա' ? 'բ' : 'ա',
  };

  const { attempt } = evaluateMockExam({
    id: 'test-1',
    mode: 'express',
    questions: exam.questions,
    answers,
    startedAt: '2026-01-01T10:00:00Z',
    completedAt: '2026-01-01T10:30:00Z',
    durationSeconds: 1800,
  });

  assert.equal(attempt.totalPoints, 39);
  assert.equal(attempt.maxPoints, 40);
  assert.equal(attempt.percentage, 98);
  assert.deepEqual(attempt.missedQuestionIds, [firstQ.id]);
});

test('Armenian student name validation & slug normalization work cleanly', () => {
  assert.equal(validateStudentName('').valid, false);
  assert.equal(validateStudentName('Ա').valid, false);
  assert.equal(validateStudentName('Անի Մարտիրոսյան').valid, true);
  assert.equal(normalizeStudentSlug('  Անի   Մարտիրոսյան  '), 'անի-մարտիրոսյան');
  assert.equal(formatExamTimer(9000), '02:30:00');
  assert.equal(formatExamTimer(65), '01:05');
});

test('Weak topic ranking prioritizes chapters with most active mistakes', () => {
  const sampleQ = STATIC_QUESTIONS[0];
  const profile: StudentProfile = {
    slug: 'ani',
    displayName: 'Անի',
    createdAt: '2026-01-01T00:00:00Z',
    lastActiveAt: '2026-01-01T00:00:00Z',
    totalAnswered: 5,
    totalCorrect: 3,
    totalPointsEarned: 3,
    totalPointsPossible: 5,
    chapterProgress: {
      [sampleQ.chapterId]: {
        chapterId: sampleQ.chapterId,
        answeredIds: [sampleQ.id],
        correctIds: [],
        attempts: 2,
        lastPracticedAt: '2026-01-01T00:00:00Z',
      },
    },
    mistakes: {
      [sampleQ.id]: {
        questionId: sampleQ.id,
        questionSnapshot: sampleQ,
        lastWrongAnswer: { type: 'mcq', selected: 'ա' },
        wrongCount: 2,
        resolved: false,
        lastMissedAt: '2026-01-01T00:00:00Z',
      },
    },
    examHistory: [],
    aiGeneratedQuestions: [],
  };

  assert.equal(computeAverageScore(profile), 60);
  const weak = computeWeakTopics(profile, CHAPTERS);
  assert.ok(weak.length >= 1);
  assert.equal(weak[0].chapterId, sampleQ.chapterId);
  assert.equal(weak[0].activeMistakes, 1);
});
