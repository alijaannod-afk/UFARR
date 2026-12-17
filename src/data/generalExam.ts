import type { ExamQuestion } from '../types/curriculum.ts';
import { CHAPTER_QUESTION_BANKS } from './chapters/index.ts';

/**
 * Combined general exam question bank assembled from all 13 active UFAR exam chapter modules.
 */
export const GENERAL_EXAM_QUESTIONS: ExamQuestion[] = Object.values(CHAPTER_QUESTION_BANKS).flat();

export function getGeneralExamPool(aiQuestions: ExamQuestion[] = []): ExamQuestion[] {
  return aiQuestions.length > 0
    ? [...GENERAL_EXAM_QUESTIONS, ...aiQuestions]
    : GENERAL_EXAM_QUESTIONS;
}
