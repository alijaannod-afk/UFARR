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
      assert.deepEqual(
        q.leftItems.map((i) => i.id),
        ['1', '2', '3', '4'],
        `Matching ${q.id} leftItems ids invalid`,
      );
      const rightIds = q.rightItems.map((i) => i.id);
      assert.ok(
        rightIds.join(',') === 'ա,բ,գ,դ' || rightIds.join(',') === 'ա,բ,գ,դ,ե',
        `Matching ${q.id} rightItems ids invalid: ${rightIds.join(',')}`,
      );
      const assigned = Object.values(q.correctPairs);
      assert.equal(new Set(assigned).size, 4, `Matching ${q.id} must map to 4 distinct right items`);
      for (const k of ['1', '2', '3', '4'] as const) {
        assert.ok(rightIds.includes(q.correctPairs[k]), `Matching ${q.id} pair ${k} invalid`);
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

    // Verbatim questions imported directly from user-attached PDFs
    if (
      q.id === 'g10-ch2-q301' ||
      q.id === 'g11-ch1-q041' ||
      q.id === 'g11-ch1-q100'
    ) {
      continue;
    }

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

test('Modular chapter banks map 1-to-1 to all 13 active UFAR exam chapters and preserve all 400 Grade 9 Chapter 1 questions', async () => {
  const { CHAPTER_QUESTION_BANKS, GENERAL_EXAM_QUESTIONS, getQuestionsByChapter } = await import(
    '../data/questions'
  );

  const activeChapterIds = CHAPTERS.map((c) => c.id).sort();
  const bankChapterIds = Object.keys(CHAPTER_QUESTION_BANKS).sort();
  assert.deepEqual(bankChapterIds, activeChapterIds);

  for (const chId of activeChapterIds) {
    const bankQs = CHAPTER_QUESTION_BANKS[chId];
    assert.ok(bankQs.length >= 1, `Chapter bank ${chId} should not be empty`);
    for (const q of bankQs) {
      assert.equal(q.chapterId, chId, `Question ${q.id} placed in wrong chapter bank ${chId}`);
    }
  }

  // Grade 9 Chapter 1 must contain all 400 imported questions + 8 preserved UFAR questions = 408
  const g9Ch1 = getQuestionsByChapter('g9-ch1');
  assert.equal(g9Ch1.length, 408);
  const imported = g9Ch1.filter((q) => q.id.startsWith('g9-ch1-q'));
  assert.equal(imported.length, 400);
  assert.equal(imported.filter((q) => q.section === 1 && q.points === 1).length, 320);
  assert.equal(imported.filter((q) => q.section === 2 && q.points === 2).length, 50);
  assert.equal(imported.filter((q) => q.section === 3 && q.points === 4).length, 30);

  // Spot-check exact answers and cleaned OCR text on key questions
  const q1 = imported.find((q) => q.id === 'g9-ch1-q001') as McqQuestion;
  assert.equal(q1.correctOption, 'բ');
  const q194 = imported.find((q) => q.id === 'g9-ch1-q194') as McqQuestion;
  assert.ok(q194.options.some((o) => o.text.includes('գիլդիաների')));
  const q321 = imported.find((q) => q.id === 'g9-ch1-q321') as McqQuestion;
  assert.equal(q321.section, 2);
  assert.equal(q321.points, 2);
  assert.equal(q321.correctOption, 'գ');
  const q382 = imported.find((q) => q.id === 'g9-ch1-q382') as MatchingQuestion;
  assert.deepEqual(q382.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  const q400 = imported.find((q) => q.id === 'g9-ch1-q400') as MatchingQuestion;
  assert.deepEqual(q400.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  assert.ok(q400.pageNumber >= 3 && q400.pageNumber <= 39);

  // Grade 9 Chapter 2 must contain all 400 imported questions + 1 preserved UFAR question = 401
  const g9Ch2 = getQuestionsByChapter('g9-ch2');
  assert.equal(g9Ch2.length, 401);
  const importedCh2 = g9Ch2.filter((q) => q.id.startsWith('g9-ch2-q'));
  assert.equal(importedCh2.length, 400);
  assert.equal(importedCh2.filter((q) => q.section === 1 && q.points === 1).length, 320);
  assert.equal(importedCh2.filter((q) => q.section === 2 && q.points === 2).length, 50);
  assert.equal(importedCh2.filter((q) => q.section === 3 && q.points === 4).length, 30);

  const ch2Q1 = importedCh2.find((q) => q.id === 'g9-ch2-q001') as McqQuestion;
  assert.equal(ch2Q1.correctOption, 'բ');
  assert.ok(ch2Q1.prompt.includes('Մահաթմա Գանդի') || ch2Q1.options.some((o) => o.text.includes('Մահաթմա Գանդի')));
  const ch2Q14 = importedCh2.find((q) => q.id === 'g9-ch2-q014') as McqQuestion;
  assert.equal(ch2Q14.correctOption, 'գ');
  const ch2Q321 = importedCh2.find((q) => q.id === 'g9-ch2-q321') as McqQuestion;
  assert.equal(ch2Q321.section, 2);
  assert.equal(ch2Q321.points, 2);
  assert.equal(ch2Q321.correctOption, 'գ');
  const ch2Q352 = importedCh2.find((q) => q.id === 'g9-ch2-q352') as McqQuestion;
  assert.equal(ch2Q352.correctOption, 'բ');
  assert.ok(ch2Q352.pageNumber >= 40 && ch2Q352.pageNumber <= 58);
  const ch2Q371 = importedCh2.find((q) => q.id === 'g9-ch2-q371') as MatchingQuestion;
  assert.deepEqual(ch2Q371.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  const ch2Q400 = importedCh2.find((q) => q.id === 'g9-ch2-q400') as MatchingQuestion;
  assert.deepEqual(ch2Q400.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  assert.ok(ch2Q400.pageNumber >= 40 && ch2Q400.pageNumber <= 58);

  // Grade 9 Chapter 3 must contain all 400 imported questions + 1 preserved UFAR question = 401
  const g9Ch3 = getQuestionsByChapter('g9-ch3');
  assert.equal(g9Ch3.length, 401);
  assert.ok(g9Ch3.some((q) => q.id === 'q2-003'));
  const importedCh3 = g9Ch3.filter((q) => q.id.startsWith('g9-ch3-q'));
  assert.equal(importedCh3.length, 400);
  assert.equal(importedCh3.filter((q) => q.section === 1 && q.points === 1).length, 280);
  assert.equal(importedCh3.filter((q) => q.section === 2 && q.points === 2).length, 80);
  assert.equal(importedCh3.filter((q) => q.section === 3 && q.points === 4).length, 40);

  const ch3Q1 = importedCh3.find((q) => q.id === 'g9-ch3-q001') as McqQuestion;
  assert.equal(ch3Q1.correctOption, 'բ');
  assert.equal(ch3Q1.pageNumber, 59);
  const ch3Q91 = importedCh3.find((q) => q.id === 'g9-ch3-q091') as MatchingQuestion;
  assert.deepEqual(ch3Q91.correctPairs, { '1': 'դ', '2': 'ա', '3': 'գ', '4': 'բ' });
  const ch3Q128 = importedCh3.find((q) => q.id === 'g9-ch3-q128') as McqQuestion;
  assert.equal(ch3Q128.correctOption, 'գ');
  const ch3Q145 = importedCh3.find((q) => q.id === 'g9-ch3-q145') as McqQuestion;
  assert.equal(ch3Q145.correctOption, 'գ');
  const ch3Q163 = importedCh3.find((q) => q.id === 'g9-ch3-q163') as McqQuestion;
  assert.equal(ch3Q163.correctOption, 'գ');
  const ch3Q216 = importedCh3.find((q) => q.id === 'g9-ch3-q216') as McqQuestion;
  assert.equal(ch3Q216.correctOption, 'գ');
  const ch3Q300 = importedCh3.find((q) => q.id === 'g9-ch3-q300') as MatchingQuestion;
  assert.deepEqual(ch3Q300.correctPairs, { '1': 'դ', '2': 'բ', '3': 'ա', '4': 'գ' });
  const ch3Q391 = importedCh3.find((q) => q.id === 'g9-ch3-q391') as MatchingQuestion;
  assert.deepEqual(ch3Q391.correctPairs, { '1': 'դ', '2': 'բ', '3': 'գ', '4': 'ա' });
  const ch3Q400 = importedCh3.find((q) => q.id === 'g9-ch3-q400') as MatchingQuestion;
  assert.deepEqual(ch3Q400.correctPairs, { '1': 'բ', '2': 'գ', '3': 'ա', '4': 'դ' });
  assert.ok(ch3Q400.pageNumber >= 59 && ch3Q400.pageNumber <= 77);

  // Grade 9 Chapter 4 must contain all 400 imported questions + 1 preserved UFAR question = 401
  const g9Ch4 = getQuestionsByChapter('g9-ch4');
  assert.equal(g9Ch4.length, 401);
  assert.ok(g9Ch4.some((q) => q.id === 'q1-065'));
  const importedCh4 = g9Ch4.filter((q) => q.id.startsWith('g9-ch4-q'));
  assert.equal(importedCh4.length, 400);
  assert.equal(importedCh4.filter((q) => q.section === 1 && q.points === 1).length, 280);
  assert.equal(importedCh4.filter((q) => q.section === 2 && q.points === 2).length, 80);
  assert.equal(importedCh4.filter((q) => q.section === 3 && q.points === 4).length, 40);

  const ch4Q1 = importedCh4.find((q) => q.id === 'g9-ch4-q001') as McqQuestion;
  assert.equal(ch4Q1.correctOption, 'դ');
  assert.equal(ch4Q1.pageNumber, 78);
  const ch4Q15 = importedCh4.find((q) => q.id === 'g9-ch4-q015') as McqQuestion;
  assert.equal(ch4Q15.correctOption, 'դ');
  const ch4Q91 = importedCh4.find((q) => q.id === 'g9-ch4-q091') as MatchingQuestion;
  assert.deepEqual(ch4Q91.correctPairs, { '1': 'բ', '2': 'գ', '3': 'դ', '4': 'ա' });
  const ch4Q155 = importedCh4.find((q) => q.id === 'g9-ch4-q155') as McqQuestion;
  assert.equal(ch4Q155.correctOption, 'դ');
  const ch4Q171 = importedCh4.find((q) => q.id === 'g9-ch4-q171') as McqQuestion;
  assert.equal(ch4Q171.section, 2);
  assert.equal(ch4Q171.points, 2);
  assert.equal(ch4Q171.correctOption, 'դ');
  const ch4Q262 = importedCh4.find((q) => q.id === 'g9-ch4-q262') as McqQuestion;
  assert.equal(ch4Q262.correctOption, 'գ');
  const ch4Q300 = importedCh4.find((q) => q.id === 'g9-ch4-q300') as MatchingQuestion;
  assert.deepEqual(ch4Q300.correctPairs, { '1': 'դ', '2': 'գ', '3': 'ա', '4': 'բ' });
  assert.ok(ch4Q300.leftItems[3].text.endsWith('պահպանմանը'));
  assert.ok(!ch4Q300.leftItems[3].text.includes('Պատասխան'));
  assert.ok(!ch4Q300.rightItems[3].text.includes('1 — 2'));
  const ch4Q400 = importedCh4.find((q) => q.id === 'g9-ch4-q400') as MatchingQuestion;
  assert.deepEqual(ch4Q400.correctPairs, { '1': 'ա', '2': 'դ', '3': 'բ', '4': 'գ' });
  assert.ok(ch4Q400.pageNumber >= 78 && ch4Q400.pageNumber <= 87);

  // Grade 9 Chapter 5 must contain all 400 imported questions + 1 preserved UFAR question = 401
  const g9Ch5 = getQuestionsByChapter('g9-ch5');
  assert.equal(g9Ch5.length, 401);
  assert.ok(g9Ch5.some((q) => q.id === 'q3-004'));
  const importedCh5 = g9Ch5.filter((q) => q.id.startsWith('g9-ch5-q'));
  assert.equal(importedCh5.length, 400);

  for (const mq of [...importedCh4, ...importedCh5].filter(
    (q): q is MatchingQuestion => q.type === 'matching',
  )) {
    for (const item of [...mq.leftItems, ...mq.rightItems]) {
      assert.ok(
        !/Պատասխան|1\s*—\s*2/.test(item.text),
        `Leaked table artifact in ${mq.id} (${item.id}): ${item.text}`,
      );
    }
  }
  assert.equal(importedCh5.filter((q) => q.section === 1 && q.points === 1).length, 320);
  assert.equal(importedCh5.filter((q) => q.section === 2 && q.points === 2).length, 50);
  assert.equal(importedCh5.filter((q) => q.section === 3 && q.points === 4).length, 30);

  const ch5Q1 = importedCh5.find((q) => q.id === 'g9-ch5-q001') as McqQuestion;
  assert.equal(ch5Q1.correctOption, 'ա');
  assert.equal(ch5Q1.pageNumber, 88);
  const ch5Q3 = importedCh5.find((q) => q.id === 'g9-ch5-q003') as McqQuestion;
  assert.equal(ch5Q3.correctOption, 'գ');
  const ch5Q199 = importedCh5.find((q) => q.id === 'g9-ch5-q199') as McqQuestion;
  assert.equal(ch5Q199.correctOption, 'բ');
  const ch5Q323 = importedCh5.find((q) => q.id === 'g9-ch5-q323') as McqQuestion;
  assert.equal(ch5Q323.section, 2);
  assert.equal(ch5Q323.points, 2);
  assert.equal(ch5Q323.correctOption, 'ա');
  const ch5Q371 = importedCh5.find((q) => q.id === 'g9-ch5-q371') as MatchingQuestion;
  assert.deepEqual(ch5Q371.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  const ch5Q386 = importedCh5.find((q) => q.id === 'g9-ch5-q386') as MatchingQuestion;
  assert.deepEqual(ch5Q386.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  const ch5Q400 = importedCh5.find((q) => q.id === 'g9-ch5-q400') as MatchingQuestion;
  assert.deepEqual(ch5Q400.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  assert.ok(ch5Q400.pageNumber >= 88 && ch5Q400.pageNumber <= 102);

  // Grade 9 Chapter 6 must contain all 400 imported questions + 5 preserved UFAR questions = 405
  const g9Ch6 = getQuestionsByChapter('g9-ch6');
  assert.equal(g9Ch6.length, 405);
  assert.ok(g9Ch6.some((q) => q.id === 'q1-041'));
  assert.ok(g9Ch6.some((q) => q.id === 'q3-015'));
  const importedCh6 = g9Ch6.filter((q) => q.id.startsWith('g9-ch6-q'));
  assert.equal(importedCh6.length, 400);
  assert.equal(importedCh6.filter((q) => q.section === 1 && q.points === 1).length, 320);
  assert.equal(importedCh6.filter((q) => q.section === 2 && q.points === 2).length, 50);
  assert.equal(importedCh6.filter((q) => q.section === 3 && q.points === 4).length, 30);

  const ch6Q1 = importedCh6.find((q) => q.id === 'g9-ch6-q001') as McqQuestion;
  assert.equal(ch6Q1.correctOption, 'ա');
  assert.equal(ch6Q1.pageNumber, 103);
  const ch6Q182 = importedCh6.find((q) => q.id === 'g9-ch6-q182') as McqQuestion;
  assert.equal(ch6Q182.correctOption, 'գ');
  assert.equal(ch6Q182.pageNumber, 111);
  const ch6Q236 = importedCh6.find((q) => q.id === 'g9-ch6-q236') as McqQuestion;
  assert.equal(ch6Q236.correctOption, 'գ');
  const ch6Q289 = importedCh6.find((q) => q.id === 'g9-ch6-q289') as McqQuestion;
  assert.equal(ch6Q289.correctOption, 'գ');
  const ch6Q321 = importedCh6.find((q) => q.id === 'g9-ch6-q321') as McqQuestion;
  assert.equal(ch6Q321.section, 2);
  assert.equal(ch6Q321.points, 2);
  const ch6Q371 = importedCh6.find((q) => q.id === 'g9-ch6-q371') as MatchingQuestion;
  assert.deepEqual(ch6Q371.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  const ch6Q398 = importedCh6.find((q) => q.id === 'g9-ch6-q398') as MatchingQuestion;
  assert.equal(ch6Q398.leftItems.length, 4);
  assert.equal(ch6Q398.rightItems.length, 4);
  assert.ok(!ch6Q398.leftItems[3].text.includes('պատիժ կրող'));
  const ch6Q400 = importedCh6.find((q) => q.id === 'g9-ch6-q400') as MatchingQuestion;
  assert.deepEqual(ch6Q400.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  assert.ok(ch6Q400.pageNumber >= 103 && ch6Q400.pageNumber <= 142);

  // Grade 10 Theme 1 must contain 400 imported + 308 supplementary unique + 10 preserved UFAR questions = 718
  const g10Ch1 = getQuestionsByChapter('g10-ch1');
  assert.equal(g10Ch1.length, 718);
  assert.ok(g10Ch1.some((q) => q.id === 'q1-006'));
  assert.ok(g10Ch1.some((q) => q.id === 'q3-017'));
  const importedG10Ch1 = g10Ch1.filter((q) => q.id.startsWith('g10-ch1-q'));
  assert.equal(importedG10Ch1.length, 400);
  assert.equal(importedG10Ch1.filter((q) => q.section === 1 && q.points === 1).length, 280);
  assert.equal(importedG10Ch1.filter((q) => q.section === 2 && q.points === 2).length, 80);
  assert.equal(importedG10Ch1.filter((q) => q.section === 3 && q.points === 4).length, 40);

  const extraG10Ch1 = g10Ch1.filter((q) => q.id.startsWith('g10-ch1-s'));
  assert.equal(extraG10Ch1.length, 308);
  assert.equal(extraG10Ch1.filter((q) => q.section === 1 && q.points === 1).length, 234);
  assert.equal(extraG10Ch1.filter((q) => q.section === 2 && q.points === 2).length, 44);
  assert.equal(extraG10Ch1.filter((q) => q.section === 3 && q.points === 4).length, 30);

  const g10S1 = extraG10Ch1.find((q) => q.id === 'g10-ch1-s001') as McqQuestion;
  assert.equal(g10S1.correctOption, 'ա');
  assert.equal(g10S1.pageNumber, 4);
  const g10SFirstMatch = extraG10Ch1.find((q) => q.type === 'matching') as MatchingQuestion;
  assert.equal(g10SFirstMatch.rightItems.length, 5);
  assert.deepEqual(g10SFirstMatch.correctPairs, { '1': 'գ', '2': 'ա', '3': 'դ', '4': 'բ' });

  const g10Q1 = importedG10Ch1.find((q) => q.id === 'g10-ch1-q001') as McqQuestion;
  assert.equal(g10Q1.correctOption, 'գ');
  assert.equal(g10Q1.pageNumber, 4);
  const g10Q14 = importedG10Ch1.find((q) => q.id === 'g10-ch1-q014') as McqQuestion;
  assert.equal(g10Q14.correctOption, 'բ');
  const g10Q71 = importedG10Ch1.find((q) => q.id === 'g10-ch1-q071') as McqQuestion;
  assert.equal(g10Q71.section, 2);
  assert.equal(g10Q71.points, 2);
  assert.equal(g10Q71.correctOption, 'գ');
  const g10Q91 = importedG10Ch1.find((q) => q.id === 'g10-ch1-q091') as MatchingQuestion;
  assert.deepEqual(g10Q91.correctPairs, { '1': 'գ', '2': 'ա', '3': 'դ', '4': 'բ' });
  const g10Q178 = importedG10Ch1.find((q) => q.id === 'g10-ch1-q178') as McqQuestion;
  assert.equal(g10Q178.correctOption, 'ա');
  const g10Q296 = importedG10Ch1.find((q) => q.id === 'g10-ch1-q296') as MatchingQuestion;
  assert.deepEqual(g10Q296.correctPairs, { '1': 'բ', '2': 'ա', '3': 'դ', '4': 'գ' });
  const g10Q400 = importedG10Ch1.find((q) => q.id === 'g10-ch1-q400') as MatchingQuestion;
  assert.deepEqual(g10Q400.correctPairs, { '1': 'բ', '2': 'գ', '3': 'ա', '4': 'դ' });
  assert.ok(g10Q400.leftItems[1].text.includes('պետության մեջ'));

  for (const mq of [...importedCh6, ...importedG10Ch1, ...extraG10Ch1].filter(
    (q): q is MatchingQuestion => q.type === 'matching',
  )) {
    for (const item of [...mq.leftItems, ...mq.rightItems]) {
      assert.ok(
        !/Պատասխան(?![ա-ֆԱ-Ֆ])|1\s*—\s*2|1\s*—\s*_{2,}/.test(item.text),
        `Leaked table artifact in ${mq.id} (${item.id}): ${item.text}`,
      );
    }
  }

  // Total static question bank must now equal 5736
  assert.equal(STATIC_QUESTIONS.length, 5736);

  // Grade 10 Theme 2 must contain all 400 imported questions + 14 preserved UFAR questions = 414
  const g10Ch2 = getQuestionsByChapter('g10-ch2');
  assert.equal(g10Ch2.length, 414);
  assert.ok(g10Ch2.some((q) => q.id === 'q1-054'));
  assert.ok(g10Ch2.some((q) => q.id === 'q3-019'));
  const importedG10Ch2 = g10Ch2.filter((q) => q.id.startsWith('g10-ch2-q'));
  assert.equal(importedG10Ch2.length, 400);
  assert.equal(importedG10Ch2.filter((q) => q.section === 1 && q.points === 1).length, 325);
  assert.equal(importedG10Ch2.filter((q) => q.section === 2 && q.points === 2).length, 45);
  assert.equal(importedG10Ch2.filter((q) => q.section === 3 && q.points === 4).length, 30);

  const g10Ch2Q1 = importedG10Ch2.find((q) => q.id === 'g10-ch2-q001') as McqQuestion;
  assert.equal(g10Ch2Q1.correctOption, 'բ');
  assert.equal(g10Ch2Q1.pageNumber, 19);
  const g10Ch2Q30 = importedG10Ch2.find((q) => q.id === 'g10-ch2-q030') as McqQuestion;
  assert.equal(g10Ch2Q30.correctOption, 'գ');
  const g10Ch2Q31 = importedG10Ch2.find((q) => q.id === 'g10-ch2-q031') as McqQuestion;
  assert.equal(g10Ch2Q31.correctOption, 'բ');
  const g10Ch2Q191 = importedG10Ch2.find((q) => q.id === 'g10-ch2-q191') as MatchingQuestion;
  assert.equal(g10Ch2Q191.rightItems.length, 5);
  assert.deepEqual(g10Ch2Q191.correctPairs, { '1': 'գ', '2': 'ա', '3': 'դ', '4': 'ե' });
  const g10Ch2Q198 = importedG10Ch2.find((q) => q.id === 'g10-ch2-q198') as MatchingQuestion;
  assert.equal(g10Ch2Q198.rightItems.length, 5);
  assert.deepEqual(g10Ch2Q198.correctPairs, { '1': 'բ', '2': 'դ', '3': 'ե', '4': 'ա' });
  const g10Ch2Q391 = importedG10Ch2.find((q) => q.id === 'g10-ch2-q391') as MatchingQuestion;
  assert.equal(g10Ch2Q391.rightItems.length, 5);
  assert.deepEqual(g10Ch2Q391.correctPairs, { '1': 'բ', '2': 'դ', '3': 'ա', '4': 'ե' });
  const g10Ch2Q400 = importedG10Ch2.find((q) => q.id === 'g10-ch2-q400') as MatchingQuestion;
  assert.equal(g10Ch2Q400.rightItems.length, 5);
  assert.deepEqual(g10Ch2Q400.correctPairs, { '1': 'ա', '2': 'բ', '3': 'դ', '4': 'գ' });
  for (const q of importedG10Ch2) {
    assert.ok(!/[\u0600-\u06FF\u0E00-\u0E7F\u0400-\u04FF\u4E00-\u9FFF]/.test(JSON.stringify(q)), `OCR glitch in ${q.id}`);
  }

  // Grade 11 Theme 1 must contain all 400 imported questions + 66 preserved UFAR questions = 466
  const g11Ch1 = getQuestionsByChapter('g11-ch1');
  assert.equal(g11Ch1.length, 466);
  assert.ok(g11Ch1.some((q) => q.id === 'q1-001'));
  assert.ok(g11Ch1.some((q) => q.id === 'q3-012'));
  const importedG11Ch1 = g11Ch1.filter((q) => q.id.startsWith('g11-ch1-q'));
  assert.equal(importedG11Ch1.length, 400);
  assert.equal(importedG11Ch1.filter((q) => q.section === 1 && q.points === 1).length, 300);
  assert.equal(importedG11Ch1.filter((q) => q.section === 2 && q.points === 2).length, 60);
  assert.equal(importedG11Ch1.filter((q) => q.section === 3 && q.points === 4).length, 40);

  const g11Ch1Q1 = importedG11Ch1.find((q) => q.id === 'g11-ch1-q001') as McqQuestion;
  assert.equal(g11Ch1Q1.correctOption, 'գ');
  assert.equal(g11Ch1Q1.pageNumber, 5);
  const g11Ch1Q76 = importedG11Ch1.find((q) => q.id === 'g11-ch1-q076') as McqQuestion;
  assert.equal(g11Ch1Q76.section, 2);
  assert.equal(g11Ch1Q76.points, 2);
  assert.equal(g11Ch1Q76.correctOption, 'դ');
  const g11Ch1Q91 = importedG11Ch1.find((q) => q.id === 'g11-ch1-q091') as MatchingQuestion;
  assert.deepEqual(g11Ch1Q91.correctPairs, { '1': 'բ', '2': 'ա', '3': 'գ', '4': 'դ' });
  const g11Ch1Q200 = importedG11Ch1.find((q) => q.id === 'g11-ch1-q200') as MatchingQuestion;
  assert.deepEqual(g11Ch1Q200.correctPairs, { '1': 'ա', '2': 'դ', '3': 'բ', '4': 'գ' });
  const g11Ch1Q300 = importedG11Ch1.find((q) => q.id === 'g11-ch1-q300') as MatchingQuestion;
  assert.deepEqual(g11Ch1Q300.correctPairs, { '1': 'գ', '2': 'դ', '3': 'բ', '4': 'ա' });
  const g11Ch1Q400 = importedG11Ch1.find((q) => q.id === 'g11-ch1-q400') as MatchingQuestion;
  assert.deepEqual(g11Ch1Q400.correctPairs, { '1': 'գ', '2': 'ա', '3': 'բ', '4': 'դ' });
  assert.ok(g11Ch1Q400.pageNumber >= 5 && g11Ch1Q400.pageNumber <= 45);

  // Grade 11 Theme 3 must contain 400 imported + 83 unique supplementary + 7 preserved UFAR questions = 490
  const g11Ch3 = getQuestionsByChapter('g11-ch3');
  assert.equal(g11Ch3.length, 490);
  assert.ok(g11Ch3.some((q) => q.id === 'q1-021'));
  assert.ok(g11Ch3.some((q) => q.id === 'q3-016'));
  const importedG11Ch3 = g11Ch3.filter((q) => q.id.startsWith('g11-ch3-q'));
  assert.equal(importedG11Ch3.length, 400);
  assert.equal(importedG11Ch3.filter((q) => q.section === 1 && q.points === 1).length, 280);
  assert.equal(importedG11Ch3.filter((q) => q.section === 2 && q.points === 2).length, 80);
  assert.equal(importedG11Ch3.filter((q) => q.section === 3 && q.points === 4).length, 40);

  const extraG11Ch3 = g11Ch3.filter((q) => q.id.startsWith('g11-ch3-s'));
  assert.equal(extraG11Ch3.length, 83);
  assert.equal(extraG11Ch3.filter((q) => q.section === 1 && q.points === 1).length, 39);
  assert.equal(extraG11Ch3.filter((q) => q.section === 2 && q.points === 2).length, 24);
  assert.equal(extraG11Ch3.filter((q) => q.section === 3 && q.points === 4).length, 20);

  const g11Ch3Q1 = importedG11Ch3.find((q) => q.id === 'g11-ch3-q001') as McqQuestion;
  assert.equal(g11Ch3Q1.correctOption, 'բ');
  assert.equal(g11Ch3Q1.pageNumber, 77);
  const g11Ch3Q71 = importedG11Ch3.find((q) => q.id === 'g11-ch3-q071') as McqQuestion;
  assert.equal(g11Ch3Q71.section, 2);
  assert.equal(g11Ch3Q71.points, 2);
  assert.equal(g11Ch3Q71.correctOption, 'բ');
  const g11Ch3Q92 = importedG11Ch3.find((q) => q.id === 'g11-ch3-q092') as MatchingQuestion;
  assert.deepEqual(g11Ch3Q92.correctPairs, { '1': 'բ', '2': 'ա', '3': 'գ', '4': 'դ' });
  const g11Ch3Q250 = importedG11Ch3.find((q) => q.id === 'g11-ch3-q250') as MatchingQuestion;
  assert.deepEqual(g11Ch3Q250.correctPairs, { '1': 'դ', '2': 'գ', '3': 'բ', '4': 'ա' });
  const g11Ch3Q400 = importedG11Ch3.find((q) => q.id === 'g11-ch3-q400') as MatchingQuestion;
  assert.deepEqual(g11Ch3Q400.correctPairs, { '1': 'բ', '2': 'դ', '3': 'ա', '4': 'գ' });
  assert.ok(g11Ch3Q400.pageNumber >= 77 && g11Ch3Q400.pageNumber <= 108);

  // Grade 11 Theme 4 must contain 400 imported + 4 preserved UFAR questions = 404
  const g11Ch4 = getQuestionsByChapter('g11-ch4');
  assert.equal(g11Ch4.length, 404);
  assert.ok(g11Ch4.some((q) => q.id === 'q1-064'));
  assert.ok(g11Ch4.some((q) => q.id === 'q3-005'));
  const importedG11Ch4 = g11Ch4.filter((q) => q.id.startsWith('g11-ch4-q'));
  assert.equal(importedG11Ch4.length, 400);
  assert.equal(importedG11Ch4.filter((q) => q.section === 1 && q.points === 1).length, 280);
  assert.equal(importedG11Ch4.filter((q) => q.section === 2 && q.points === 2).length, 80);
  assert.equal(importedG11Ch4.filter((q) => q.section === 3 && q.points === 4).length, 40);
  const g11Ch4Q91 = importedG11Ch4.find((q) => q.id === 'g11-ch4-q091') as MatchingQuestion;
  assert.deepEqual(g11Ch4Q91.correctPairs, { '1': 'ա', '2': 'դ', '3': 'գ', '4': 'բ' });

  // Grade 11 Theme 5 must contain 400 imported + 16 preserved UFAR questions = 416
  const g11Ch5 = getQuestionsByChapter('g11-ch5');
  assert.equal(g11Ch5.length, 416);
  assert.ok(g11Ch5.some((q) => q.id === 'q1-029'));
  assert.ok(g11Ch5.some((q) => q.id === 'q3-020'));
  const importedG11Ch5 = g11Ch5.filter((q) => q.id.startsWith('g11-ch5-q'));
  assert.equal(importedG11Ch5.length, 400);
  assert.equal(importedG11Ch5.filter((q) => q.section === 1 && q.points === 1).length, 280);
  assert.equal(importedG11Ch5.filter((q) => q.section === 2 && q.points === 2).length, 80);
  assert.equal(importedG11Ch5.filter((q) => q.section === 3 && q.points === 4).length, 40);
  const g11Ch5Q91 = importedG11Ch5.find((q) => q.id === 'g11-ch5-q091') as MatchingQuestion;
  assert.deepEqual(g11Ch5Q91.correctPairs, { '1': 'ա', '2': 'գ', '3': 'դ', '4': 'բ' });

  // Grade 11 Theme 6 must contain 400 imported + 11 preserved UFAR questions = 411
  const g11Ch6 = getQuestionsByChapter('g11-ch6');
  assert.equal(g11Ch6.length, 411);
  assert.ok(g11Ch6.some((q) => q.id === 'q1-028'));
  assert.ok(g11Ch6.some((q) => q.id === 'q3-010'));
  const importedG11Ch6 = g11Ch6.filter((q) => q.id.startsWith('g11-ch6-q'));
  assert.equal(importedG11Ch6.length, 400);
  assert.equal(importedG11Ch6.filter((q) => q.section === 1 && q.points === 1).length, 280);
  assert.equal(importedG11Ch6.filter((q) => q.section === 2 && q.points === 2).length, 80);
  assert.equal(importedG11Ch6.filter((q) => q.section === 3 && q.points === 4).length, 40);
  const g11Ch6Q91 = importedG11Ch6.find((q) => q.id === 'g11-ch6-q091') as MatchingQuestion;
  assert.deepEqual(g11Ch6Q91.correctPairs, { '1': 'գ', '2': 'դ', '3': 'բ', '4': 'ա' });

  const allNewG11 = [
    ...importedG11Ch1,
    ...importedG11Ch3,
    ...extraG11Ch3,
    ...importedG11Ch4,
    ...importedG11Ch5,
    ...importedG11Ch6,
  ];
  for (const q of allNewG11) {
    assert.ok(
      !/[\u0600-\u06FF\u0E00-\u0E7F\u0400-\u04FF\u4E00-\u9FFF\uFB13-\uFB17\uFEFF]/.test(JSON.stringify(q)),
      `OCR/ligature glitch in ${q.id}`,
    );
    if (q.type === 'matching') {
      for (const item of [...q.leftItems, ...q.rightItems]) {
        assert.ok(
          !/\b1\s*2\s*$|\b3\s*4\s*$|\b1\s+2\s+3\s+4\b|Պատասխան(?![ա-ֆԱ-Ֆ])/.test(item.text),
          `Leaked table artifact in ${q.id} (${item.id}): ${item.text}`,
        );
      }
    }
  }

  // General exam draws across all 3 textbooks fairly (not dominated by a single chapter)
  const fullExam = buildMockExam(GENERAL_EXAM_QUESTIONS, 'full', 123);
  const textbooksCovered = new Set(fullExam.questions.map((q) => q.textbookId));
  assert.deepEqual([...textbooksCovered].sort(), ['grade10', 'grade11', 'grade9']);
  const chaptersCovered = new Set(fullExam.questions.map((q) => q.chapterId));
  assert.ok(chaptersCovered.size >= 10, `Expected >=10 chapters in full exam, got ${chaptersCovered.size}`);
});

