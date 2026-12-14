import type {
  AiExplanationResult,
  AiStudyGuidanceResult,
  ExamQuestion,
  ExamSection,
  MockExamAttempt,
  StudentProfile,
  TextbookId,
  UserAnswerValue,
} from '../types/curriculum';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : 'Սերվերի հարցման ժամանակ առաջացավ սխալ։';
    throw new Error(message);
  }
  return payload as T;
}

export function fetchDefaultProfile(): Promise<{ profile: StudentProfile }> {
  return requestJson('/api/profile');
}

export function submitPracticeAnswer(params: {
  questionId: string;
  answer: UserAnswerValue;
  fromMistakesReview?: boolean;
}): Promise<{
  profile: StudentProfile;
  earnedPoints: number;
  maxPoints: number;
  isFullyCorrect: boolean;
}> {
  return requestJson('/api/profile/answer', {
    method: 'POST',
    body: JSON.stringify({
      questionId: params.questionId,
      answer: params.answer,
      fromMistakesReview: Boolean(params.fromMistakesReview),
    }),
  });
}

export function submitMockExam(params: {
  attempt: MockExamAttempt;
  questionIds: string[];
  answers: Record<string, UserAnswerValue>;
}): Promise<{ profile: StudentProfile }> {
  return requestJson('/api/profile/exam', {
    method: 'POST',
    body: JSON.stringify({
      attempt: params.attempt,
      questionIds: params.questionIds,
      answers: params.answers,
    }),
  });
}

export function markMistakeResolved(questionId: string): Promise<{ profile: StudentProfile }> {
  return requestJson(`/api/profile/mistake/${encodeURIComponent(questionId)}/resolve`, {
    method: 'POST',
  });
}

export function requestAiExplanation(params: {
  questionId: string;
  userAnswer: UserAnswerValue | null;
}): Promise<{ explanation: AiExplanationResult }> {
  return requestJson('/api/ai/explain', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function generateAiChapterQuestion(params: {
  chapterId: string;
  preferredSection: ExamSection;
}): Promise<{ question: ExamQuestion; profile: StudentProfile }> {
  return requestJson('/api/ai/generate-question', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function requestAiStudyGuidance(): Promise<{ guidance: AiStudyGuidanceResult }> {
  return requestJson('/api/ai/study-guidance', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export function fetchTextbookExcerpt(
  textbookId: TextbookId,
  page: number,
): Promise<{
  textbookId: TextbookId;
  bookPage: number;
  pdfPage: number;
  text: string;
}> {
  return requestJson(
    `/api/pdf/excerpt?textbookId=${encodeURIComponent(textbookId)}&page=${encodeURIComponent(String(page))}`,
  );
}
