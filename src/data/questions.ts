import type { ExamQuestion, TextbookId } from '../types/curriculum.ts';
import { SECTION_1A_QUESTIONS } from './questionsPart1A.ts';
import { SECTION_1B_QUESTIONS } from './questionsPart1B.ts';
import { SECTION_2_QUESTIONS } from './questionsPart2.ts';
import { SECTION_3_QUESTIONS } from './questionsPart3.ts';

export const STATIC_QUESTIONS: ExamQuestion[] = [
  ...SECTION_1A_QUESTIONS,
  ...SECTION_1B_QUESTIONS,
  ...SECTION_2_QUESTIONS,
  ...SECTION_3_QUESTIONS,
];

export function getQuestionsByChapter(
  chapterId: string,
  aiQuestions: ExamQuestion[] = [],
): ExamQuestion[] {
  const combined = [...STATIC_QUESTIONS, ...aiQuestions];
  return combined.filter((q) => q.chapterId === chapterId);
}

export function getQuestionsByTextbook(
  textbookId: TextbookId,
  aiQuestions: ExamQuestion[] = [],
): ExamQuestion[] {
  const combined = [...STATIC_QUESTIONS, ...aiQuestions];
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
