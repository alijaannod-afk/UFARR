import type { ExamQuestion, TextbookId } from '../types/curriculum.ts';
import { CHAPTER_QUESTION_BANKS } from './chapters/index.ts';
import { GENERAL_EXAM_QUESTIONS, getGeneralExamPool } from './generalExam.ts';

export { CHAPTER_QUESTION_BANKS, GENERAL_EXAM_QUESTIONS, getGeneralExamPool };

export const STATIC_QUESTIONS: ExamQuestion[] = GENERAL_EXAM_QUESTIONS;

export function getQuestionsByChapter(
  chapterId: string,
  aiQuestions: ExamQuestion[] = [],
): ExamQuestion[] {
  const staticChapterQuestions = CHAPTER_QUESTION_BANKS[chapterId] ?? [];
  if (aiQuestions.length === 0) {
    return staticChapterQuestions;
  }
  return [
    ...staticChapterQuestions,
    ...aiQuestions.filter((q) => q.chapterId === chapterId),
  ];
}

export function getQuestionsByTextbook(
  textbookId: TextbookId,
  aiQuestions: ExamQuestion[] = [],
): ExamQuestion[] {
  const combined = getGeneralExamPool(aiQuestions);
  return combined.filter((q) => q.textbookId === textbookId);
}

export function getQuestionById(
  questionId: string,
  aiQuestions: ExamQuestion[] = [],
): ExamQuestion | undefined {
  return (
    STATIC_QUESTIONS.find((q) => q.id === questionId) ??
    aiQuestions.find((q) => q.id === questionId)
  );
}
