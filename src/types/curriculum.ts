export type TextbookId = 'grade9' | 'grade10' | 'grade11';

export type ExamSection = 1 | 2 | 3;

export type QuestionType = 'mcq' | 'matching';

export type DifficultyLevel = 'basic' | 'analytical' | 'matching';

export interface TextbookMeta {
  id: TextbookId;
  grade: 9 | 10 | 11;
  shortTitle: string;
  fullTitle: string;
  authors: string;
  publisherYear: string;
  pdfUrl: string;
  pdfFileName: string;
  pageOffset: number; // pdfPage = Math.max(1, bookPage + pageOffset)
  totalPages: number;
  description: string;
}

export interface KeyTerm {
  term: string;
  definition: string;
  page: number;
}

export interface LessonGuideTable {
  headers: string[];
  rows: string[][];
}

export interface LessonGuideSection {
  heading: string;
  paragraphs?: string[];
  items?: string[];
  table?: LessonGuideTable;
}

export interface LessonNote {
  id: string;
  textbookId: TextbookId;
  chapterId: string;
  code: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  summary: string;
  keyPoints: string[];
  keyTerms: KeyTerm[];
  examTips: string;
  detailedGuideLabel?: string;
  detailedSections?: LessonGuideSection[];
}

export interface ChapterMeta {
  id: string;
  textbookId: TextbookId;
  number: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  lessonIds: string[];
  examWeightLabel: string;
}

export interface QuestionOption {
  key: 'ա' | 'բ' | 'գ' | 'դ';
  text: string;
}

export type MatchingRightKey = 'ա' | 'բ' | 'գ' | 'դ' | 'ե';

export interface MatchingColumnItem {
  id: string; // '1' | '2' | '3' | '4' for left, 'ա' | 'բ' | 'գ' | 'դ' | 'ե' for right
  text: string;
}

export interface BaseQuestion {
  id: string;
  type: QuestionType;
  section: ExamSection;
  points: 1 | 2 | 4;
  difficulty: DifficultyLevel;
  textbookId: TextbookId;
  chapterId: string;
  lessonId: string;
  topicTitle: string;
  pageNumber: number;
  sourceLabel: string;
  prompt: string;
  explanation: string;
  isAiGenerated?: boolean;
}

export interface McqQuestion extends BaseQuestion {
  type: 'mcq';
  section: 1 | 2;
  points: 1 | 2;
  options: QuestionOption[];
  correctOption: 'ա' | 'բ' | 'գ' | 'դ';
}

export interface MatchingQuestion extends BaseQuestion {
  type: 'matching';
  section: 3;
  points: 4;
  leftItems: MatchingColumnItem[]; // 1, 2, 3, 4
  rightItems: MatchingColumnItem[]; // ա, բ, գ, դ (optional distractor ե)
  correctPairs: Record<'1' | '2' | '3' | '4', MatchingRightKey>;
}

export type ExamQuestion = McqQuestion | MatchingQuestion;

export type UserAnswerValue =
  | { type: 'mcq'; selected: 'ա' | 'բ' | 'գ' | 'դ' }
  | { type: 'matching'; pairs: Partial<Record<'1' | '2' | '3' | '4', MatchingRightKey>> };

export interface MistakeRecord {
  questionId: string;
  questionSnapshot: ExamQuestion;
  lastWrongAnswer: UserAnswerValue;
  wrongCount: number;
  resolved: boolean;
  lastMissedAt: string;
  resolvedAt?: string;
}

export interface ChapterProgress {
  chapterId: string;
  answeredIds: string[];
  correctIds: string[];
  attempts: number;
  lastPracticedAt: string;
}

export interface MockExamAttempt {
  id: string;
  mode: 'full' | 'express';
  startedAt: string;
  completedAt: string;
  durationSeconds: number;
  totalPoints: number;
  maxPoints: number;
  percentage: number;
  sectionBreakdown: {
    section1: { earned: number; max: number; correct: number; total: number };
    section2: { earned: number; max: number; correct: number; total: number };
    section3: { earned: number; max: number; correct: number; total: number };
  };
  missedQuestionIds: string[];
}

export interface StudentProfile {
  slug: string;
  displayName: string;
  createdAt: string;
  lastActiveAt: string;
  totalAnswered: number;
  totalCorrect: number;
  totalPointsEarned: number;
  totalPointsPossible: number;
  chapterProgress: Record<string, ChapterProgress>;
  mistakes: Record<string, MistakeRecord>;
  examHistory: MockExamAttempt[];
  aiGeneratedQuestions: ExamQuestion[];
}

export interface AiExplanationResult {
  whyWrong: string;
  whyCorrect: string;
  textbookReference: {
    textbookTitle: string;
    chapterTitle: string;
    pageNumber: number;
    pdfUrl: string;
  };
  memoryTip: string;
  followUpConcept: string;
}

export interface AiStudyGuidanceResult {
  summary: string;
  priorityTopics: Array<{
    chapterId: string;
    topicTitle: string;
    textbookTitle: string;
    pageNumber: number;
    advice: string;
  }>;
  actionPlan: string[];
}
